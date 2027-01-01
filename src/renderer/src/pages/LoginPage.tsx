import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { Cover } from '@/components/Cover';
import { Icon } from '@/components/Icon';
import { getAdapterConfig, getMusicAdapter } from '@/data/adapter';
import type { AuthProfile, MusicAuthAdapter } from '@/data/types';
import { cx, initialsOf } from '@/lib/format';
import { publicAsset } from '@/lib/publicAsset';
import { navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary } from '@/store/library';

type LoginMethod = 'qr' | 'phone' | 'email';
type PhoneLoginMode = 'password' | 'captcha';

const DEMO_NICKNAME = '晚风拾音';

function buildQrMatrix(seed: number): boolean[][] {
  const size = 27;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserve = (row: number, col: number, height: number, width: number) => {
    for (let r = row; r < row + height; r += 1) {
      for (let c = col; c < col + width; c += 1) {
        if (r >= 0 && r < size && c >= 0 && c < size) reserved[r][c] = true;
      }
    }
  };
  const placeFinder = (row: number, col: number) => {
    reserve(row - 1, col - 1, 9, 9);
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[row + r][col + c] = border || core;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // 中心留给品牌标记
  reserve(11, 11, 5, 5);
  for (let r = 11; r < 16; r += 1) {
    for (let c = 11; c < 16; c += 1) grid[r][c] = false;
  }

  // 定位时序线
  for (let i = 8; i < size - 8; i += 1) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  let state = (seed * 2654435761 + 1013904223) >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (reserved[r][c]) continue;
      grid[r][c] = random() < 0.46;
    }
  }
  return grid;
}

function QrArt({ seed }: { seed: number }) {
  const matrix = useMemo(() => buildQrMatrix(seed), [seed]);
  const size = matrix.length;
  return (
    <svg
      className="qr-svg"
      viewBox={`0 0 ${size + 4} ${size + 4}`}
      role="img"
      aria-label="演示登录二维码（非真实可扫码二维码）"
      shapeRendering="crispEdges"
    >
      <rect width={size + 4} height={size + 4} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width="1.04" height="1.04" fill="#171614" /> : null,
        ),
      )}
    </svg>
  );
}

type LiveQrStatus = 'idle' | 'loading' | 'waiting' | 'scanned' | 'expired' | 'success' | 'error';

export function LoginPage() {
  const { state: library, actions } = useLibrary();
  const [method, setMethod] = useState<LoginMethod>('qr');
  const [phoneMode, setPhoneMode] = useState<PhoneLoginMode>('password');
  const [qrSeed, setQrSeed] = useState(3);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [scanning, setScanning] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [captchaError, setCaptchaError] = useState<string | null>(null);
  const [captchaCountdown, setCaptchaCountdown] = useState(0);
  const [sendingCaptcha, setSendingCaptcha] = useState(false);
  const [captchaHint, setCaptchaHint] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailPasswordError, setEmailPasswordError] = useState<string | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const scanTimer = useRef<number | null>(null);
  const user = library.user;

  // 当前为真实数据源（网易云 / 多源聚合的主源）时启用真实账号登录；服务异常时自动回退为演示登录
  const authAdapter = useMemo<MusicAuthAdapter | undefined>(() => {
    const kind = getAdapterConfig().kind;
    if (kind === 'mock') return undefined;
    return getMusicAdapter().auth;
  }, []);
  const [liveFallback, setLiveFallback] = useState(false);
  const liveAuth = liveFallback ? undefined : authAdapter;
  const [qrStatus, setQrStatus] = useState<LiveQrStatus>('idle');
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrMessage, setQrMessage] = useState<string | null>(null);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  // 已保存的 Cookie 会话恢复（对应 /login/status）
  // 仅在进入登录页 / 数据源变化时恢复一次：退出登录后不能因 user 变空再次触发恢复，
  // 否则会与异步的 /logout 清 Cookie 产生竞态，把刚退出的会话又自动登回去。
  const userRef = useRef(user);
  userRef.current = user;
  useEffect(() => {
    if (!authAdapter || userRef.current) return;
    let cancelled = false;
    authAdapter
      .loginStatus()
      .then((profile) => {
        if (cancelled || !profile) return;
        actionsRef.current.login(profile.nickname, {
          id: profile.userId,
          signature: profile.signature || '把今晚，留给一首歌。',
        });
      })
      .catch(() => {
        // 未登录或服务不可用：保持未登录界面，不阻塞演示登录
      });
    return () => {
      cancelled = true;
    };
  }, [authAdapter]);

  // 演示二维码倒计时（真实扫码使用网易云返回的 800 过期状态）
  useEffect(() => {
    if (user || method !== 'qr' || liveAuth) return;
    setSecondsLeft(60);
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [method, qrSeed, user, liveAuth]);

  // 真实扫码登录：/login/qr/key → /login/qr/create → 轮询 /login/qr/check（800/801/802/803）
  useEffect(() => {
    if (!liveAuth || method !== 'qr' || user) return;
    let cancelled = false;
    let pollTimer = 0;
    setQrStatus('loading');
    setQrImage(null);
    setQrUrl(null);
    setQrMessage(null);

    const applyProfileAndLogin = async (fallbackNickname?: string, fallbackSignature?: string) => {
      let profile: AuthProfile | null = null;
      try {
        profile = await liveAuth.loginStatus();
      } catch {
        profile = null;
      }
      if (cancelled) return;
      const nickname = profile?.nickname || fallbackNickname || '网易云用户';
      actionsRef.current.login(nickname, {
        id: profile?.userId,
        signature: profile?.signature || fallbackSignature || '把今晚，留给一首歌。',
      });
      toast.success(`登录成功，欢迎回来，${nickname}`);
    };

    const poll = (key: string) => {
      pollTimer = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          const result = await liveAuth.qrCheck(key);
          if (cancelled) return;
          if (result.code === 800) {
            setQrStatus('expired');
            setQrMessage(result.message ?? null);
            return;
          }
          if (result.code === 803) {
            setQrStatus('success');
            await applyProfileAndLogin(result.nickname, undefined);
            return;
          }
          if (result.code === 802) {
            setQrStatus('scanned');
          } else {
            setQrStatus('waiting');
          }
          setQrMessage(result.message ?? null);
          poll(key);
        } catch (error) {
          if (cancelled) return;
          setQrStatus('error');
          setQrMessage(error instanceof Error ? error.message : '二维码状态查询失败');
          setLiveFallback(true);
          toast.info('真实登录服务暂不可用，已切换为演示登录');
        }
      }, 1800);
    };

    const start = async () => {
      try {
        const key = await liveAuth.qrKey();
        if (cancelled) return;
        const created = await liveAuth.qrCreate(key);
        if (cancelled) return;
        setQrUrl(created.qrurl);
        setQrImage(created.qrimg ?? null);
        setQrStatus('waiting');
        poll(key);
      } catch {
        if (cancelled) return;
        setLiveFallback(true);
        toast.info('真实登录服务暂不可用，已切换为演示登录');
      }
    };
    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(pollTimer);
    };
  }, [liveAuth, method, user, qrSeed]);

  useEffect(
    () => () => {
      if (scanTimer.current !== null) window.clearTimeout(scanTimer.current);
    },
    [],
  );

  // 登录态自动刷新：每 20 分钟调用 /login/refresh；窗口重新可见且距上次检查超过 10 分钟时补刷一次
  useEffect(() => {
    if (!user || !authAdapter) return;
    let lastCheck = Date.now();
    const refreshSession = () => {
      lastCheck = Date.now();
      void authAdapter.refresh().catch(() => {
        // 刷新失败不打断当前会话；下次播放地址失败时会再次走鉴权恢复
      });
    };
    const timer = window.setInterval(refreshSession, 20 * 60 * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60 * 1000) {
        refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [authAdapter, user]);

  // 验证码倒计时
  useEffect(() => {
    if (captchaCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setCaptchaCountdown((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [captchaCountdown]);

  const demoExpired = !liveAuth && secondsLeft <= 0;
  const liveExpired = Boolean(liveAuth) && qrStatus === 'expired';
  const expired = demoExpired || liveExpired;

  const handleRefreshQr = () => {
    setScanning(false);
    if (liveAuth) {
      setQrImage(null);
      setQrUrl(null);
      setQrMessage(null);
      setQrStatus('loading');
    }
    setQrSeed((value) => value + 1);
  };

  const handleMockScan = () => {
    if (expired || scanning) return;
    setScanning(true);
    scanTimer.current = window.setTimeout(() => {
      scanTimer.current = null;
      setScanning(false);
      actions.login(DEMO_NICKNAME);
      toast.success(`登录成功，欢迎回来，${DEMO_NICKNAME}`);
    }, 720);
  };

  const fillDemoAccount = () => {
    setPhone('13800138000');
    setPassword('forever2026');
    setPhoneError(null);
    setPasswordError(null);
  };

  const isServiceUnavailableMessage = (message: string): boolean =>
    /网络|请求失败|超时|Failed to fetch|ECONNREFUSED|上游接口返回 HTTP 5/i.test(message);

  const handleSendCaptcha = async () => {
    if (sendingCaptcha || captchaCountdown > 0) return;
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setPhoneError('请先输入 11 位有效手机号');
      return;
    }
    setPhoneError(null);
    setCaptchaError(null);
    if (!liveAuth) {
      setCaptchaCountdown(30);
      setCaptchaHint('演示验证码：123456（任意 4-6 位数字均可登录）');
      toast.info('演示验证码已发送：123456');
      return;
    }
    setSendingCaptcha(true);
    try {
      const result = await liveAuth.sendCaptcha(phone.trim());
      setCaptchaCountdown(60);
      setCaptchaHint(result.message || '验证码已发送，请注意查收短信');
      toast.success('验证码已发送');
    } catch (error) {
      const message = error instanceof Error ? error.message : '验证码发送失败';
      setCaptchaError(`发送失败：${message}`);
      if (isServiceUnavailableMessage(message)) {
        setLiveFallback(true);
        toast.info('真实登录服务暂不可用，已切换为演示登录');
      }
    } finally {
      setSendingCaptcha(false);
    }
  };

  const handlePhoneSubmit = async (event: FormEvent) => {
    event.preventDefault();
    let valid = true;
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setPhoneError(liveAuth ? '请输入 11 位有效手机号' : '请输入 11 位有效手机号（演示环境不会发送短信）');
      valid = false;
    } else {
      setPhoneError(null);
    }
    if (phoneMode === 'captcha') {
      if (!/^\d{4,6}$/.test(captcha.trim())) {
        setCaptchaError('请输入 4-6 位数字验证码');
        valid = false;
      } else {
        setCaptchaError(null);
      }
      setPasswordError(null);
    } else {
      if (password.length < 6) {
        setPasswordError('密码至少需要 6 位字符');
        valid = false;
      } else {
        setPasswordError(null);
      }
      setCaptchaError(null);
    }
    if (!valid) return;

    // 真实源：密码登录 /login/cellphone?password=；验证码登录 /login/cellphone?captcha=
    if (liveAuth) {
      setPhoneLoading(true);
      try {
        const profile =
          phoneMode === 'captcha'
            ? await liveAuth.loginCellphoneCaptcha(phone.trim(), captcha.trim())
            : await liveAuth.loginCellphone(phone.trim(), password);
        actions.login(profile.nickname, {
          id: profile.userId,
          signature: profile.signature || '把今晚，留给一首歌。',
        });
        setPassword('');
        setCaptcha('');
        toast.success(`登录成功，欢迎回来，${profile.nickname}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : '登录失败，请稍后重试';
        if (phoneMode === 'captcha') setCaptchaError(`登录失败：${message}`);
        else setPhoneError(`登录失败：${message}`);
        if (isServiceUnavailableMessage(message)) {
          setLiveFallback(true);
          toast.info('真实登录服务暂不可用，已切换为演示登录');
        }
      } finally {
        setPhoneLoading(false);
      }
      return;
    }

    const nickname = `听友 ${phone.slice(-4)}`;
    actions.login(nickname);
    setPassword('');
    setCaptcha('');
    toast.success(`登录成功，欢迎回来，${nickname}`);
  };

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    let valid = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('请输入有效的邮箱地址');
      valid = false;
    } else {
      setEmailError(null);
    }
    if (emailPassword.length < 6) {
      setEmailPasswordError('密码至少需要 6 位字符');
      valid = false;
    } else {
      setEmailPasswordError(null);
    }
    if (!valid) return;

    if (liveAuth) {
      setEmailLoading(true);
      try {
        const profile = await liveAuth.loginEmail(email.trim(), emailPassword);
        actions.login(profile.nickname, {
          id: profile.userId,
          signature: profile.signature || '把今晚，留给一首歌。',
        });
        setEmailPassword('');
        toast.success(`登录成功，欢迎回来，${profile.nickname}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : '登录失败，请稍后重试';
        setEmailError(`登录失败：${message}`);
        if (isServiceUnavailableMessage(message)) {
          setLiveFallback(true);
          toast.info('真实登录服务暂不可用，已切换为演示登录');
        }
      } finally {
        setEmailLoading(false);
      }
      return;
    }

    const nickname = email.trim().split('@')[0] || '邮箱听友';
    actions.login(nickname, { signature: '演示邮箱账号：仅保存在本机' });
    setEmailPassword('');
    toast.success(`登录成功，欢迎回来，${nickname}`);
  };

  const handleGuestLogin = async () => {
    if (guestLoading) return;
    if (liveAuth) {
      setGuestLoading(true);
      try {
        const profile = await liveAuth.guestLogin();
        actions.login(profile.nickname, {
          id: profile.userId,
          signature: profile.signature || '游客模式：仅本机保存临时会话',
        });
        toast.success('已进入游客模式');
      } catch (error) {
        const message = error instanceof Error ? error.message : '游客登录失败';
        if (isServiceUnavailableMessage(message) || /未返回 Cookie/i.test(message)) {
          setLiveFallback(true);
          actions.login('游客听众', { signature: '游客模式：不登录账号，先随便听听' });
          toast.info(`真实游客登录不可用（${message}），已切换为演示游客模式`);
        } else {
          toast.error(`游客登录失败：${message}`);
        }
      } finally {
        setGuestLoading(false);
      }
      return;
    }
    actions.login('游客听众', { signature: '游客模式：不登录账号，先随便听听' });
    toast.success('已进入游客模式');
  };

  const handleLogout = () => {
    if (authAdapter) {
      void authAdapter.logout().catch(() => {
        // 服务端登出失败不影响本地退出
      });
    }
    actions.logout();
    setPhone('');
    setPassword('');
    setCaptcha('');
    setCaptchaHint(null);
    setCaptchaCountdown(0);
    setEmail('');
    setEmailPassword('');
    setMethod('qr');
    toast.info('已退出登录');
  };

  const liveQrTitle =
    qrStatus === 'loading'
      ? '正在获取登录二维码…'
      : qrStatus === 'expired'
        ? '二维码已过期'
        : qrStatus === 'scanned'
          ? '已扫码，请在手机上确认'
          : qrStatus === 'success'
            ? '登录成功'
            : qrStatus === 'error'
              ? '登录状态查询失败'
              : '使用网易云音乐 App 扫码';

  const liveQrDesc =
    qrStatus === 'scanned'
      ? '已扫码，请在手机上确认登录。'
      : qrStatus === 'expired'
        ? '二维码已失效，请刷新后重新扫码。'
        : qrStatus === 'error'
          ? qrMessage || '登录服务异常，请刷新重试。'
          : qrImage
            ? '打开网易云音乐 App 扫一扫登录。登录 Cookie 仅保存在这台设备。'
            : qrUrl
              ? `二维码图片未返回，可尝试刷新或使用手机号登录。二维码地址：${qrUrl}`
              : '正在向网易云 API 服务申请二维码…';

  return (
    <div className="page login-page">
      <div className="login-layout">
        <aside className="login-visual" aria-label="ForeverMusic 介绍">
          <div className="login-visual-top">
            <BrandMark size={38} variant="light" />
            <span>ForeverMusic</span>
          </div>
          <div className="login-visual-copy">
            <span className="overline">WELCOME BACK</span>
            <h1>
              把今晚，
              <br />
              留给一首歌。
            </h1>
            <p>登录后，喜欢的歌曲与创建的歌单会有一个更安静的位置，随时回来继续听。</p>
          </div>
          <ul className="login-features">
            <li>
              <span className="login-feature-icon">
                <Icon name="lyrics" size={17} />
              </span>
              <div>
                <strong>逐字歌词</strong>
                <span>像在耳边轻声跟唱</span>
              </div>
            </li>
            <li>
              <span className="login-feature-icon">
                <Icon name="queueMusic" size={17} />
              </span>
              <div>
                <strong>歌单收藏</strong>
                <span>把不同心情分开安放</span>
              </div>
            </li>
            <li>
              <span className="login-feature-icon">
                <Icon name="headphones" size={17} />
              </span>
              <div>
                <strong>轻量桌面端</strong>
                <span>专注播放本身，不打扰</span>
              </div>
            </li>
          </ul>
          <div className="login-visual-art" aria-hidden="true">
            <span className="login-art-disc" />
            <Cover
              src={publicAsset('covers/cover-guitusheng.svg')}
              alt=""
              className="login-art-cover login-art-cover--one"
            />
            <Cover
              src={publicAsset('covers/cover-yehang.svg')}
              alt=""
              className="login-art-cover login-art-cover--two"
            />
            <Cover
              src={publicAsset('covers/cover-tokyo.svg')}
              alt=""
              className="login-art-cover login-art-cover--three"
            />
          </div>
        </aside>

        <section className="login-card" aria-label="登录">
          {user ? (
            <div className="login-account">
              <span className="login-account-badge">
                <Icon name="checkCircle" size={15} />
                已登录
              </span>
              <div className="login-account-main">
                <span className="login-account-avatar" aria-hidden="true">
                  {initialsOf(user.nickname)}
                </span>
                <div>
                  <h2>{user.nickname}</h2>
                  <p>{user.signature}</p>
                </div>
              </div>
              <div className="login-account-stats">
                <div>
                  <strong>{library.likedSongIds.length}</strong>
                  <span>喜欢的歌曲</span>
                </div>
                <div>
                  <strong>{library.playlists.length}</strong>
                  <span>创建的歌单</span>
                </div>
                <div>
                  <strong>
                    {new Date(user.loginAt).toLocaleDateString('zh-CN', {
                      month: '2-digit',
                      day: '2-digit',
                    })}
                  </strong>
                  <span>本次登录</span>
                </div>
              </div>
              <p className="login-account-note">
                <Icon name="lock" size={14} />
                {liveAuth
                  ? '已连接网易云音乐账号，登录 Cookie 仅保存在这台设备。'
                  : '当前为本地演示账号，登录状态与音乐库仅保存在这台设备。'}
              </p>
              <div className="login-account-actions">
                <button type="button" className="btn btn--filled btn--lg" onClick={() => navigate('/home')}>
                  <Icon name="home" size={19} />
                  去首页听歌
                </button>
                <button type="button" className="btn btn--outline btn--lg" onClick={handleLogout}>
                  <Icon name="logout" size={19} />
                  退出登录
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="login-card-head">
                <span className="overline">SIGN IN</span>
                <h2>登录 ForeverMusic</h2>
                <p>选择一个方式，进入你的音乐空间。</p>
              </div>

              <div className="login-methods" role="tablist" aria-label="登录方式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === 'qr'}
                  className={cx('login-method', method === 'qr' && 'is-active')}
                  onClick={() => setMethod('qr')}
                >
                  <Icon name="qrCode" size={19} />
                  扫码登录
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === 'phone'}
                  className={cx('login-method', method === 'phone' && 'is-active')}
                  onClick={() => setMethod('phone')}
                >
                  <Icon name="phone" size={18} />
                  手机号
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={method === 'email'}
                  className={cx('login-method', method === 'email' && 'is-active')}
                  onClick={() => setMethod('email')}
                >
                  <Icon name="mail" size={18} />
                  邮箱
                </button>
              </div>

              {method === 'qr' ? (
                <div className="qr-panel" role="tabpanel">
                  <div className={cx('qr-frame', expired && 'is-expired')}>
                    {liveAuth ? (
                      qrImage ? (
                        <img className="qr-image" src={qrImage} alt="网易云音乐登录二维码" />
                      ) : (
                        <div className="qr-live-placeholder" aria-live="polite">
                          {qrStatus === 'loading' || qrStatus === 'idle' ? (
                            <>
                              <span className="spinner spinner--dark" aria-hidden="true" />
                              <span>正在获取二维码</span>
                            </>
                          ) : (
                            <>
                              <Icon name="qrCode" size={30} />
                              <span>二维码图片未返回，请刷新或切换手机号登录</span>
                            </>
                          )}
                        </div>
                      )
                    ) : (
                      <>
                        <QrArt seed={qrSeed} />
                        <span className="qr-center-mark" aria-hidden="true">
                          <BrandMark size={34} />
                        </span>
                      </>
                    )}
                    {expired && (
                      <div className="qr-expired" role="alert">
                        <span>二维码已失效</span>
                        <button type="button" className="btn btn--cream btn--sm" onClick={handleRefreshQr}>
                          <Icon name="refresh" size={16} />
                          刷新二维码
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="qr-copy">
                    <p className="qr-title">
                      {liveAuth ? liveQrTitle : expired ? '二维码已过期' : '使用演示扫码登录'}
                      {!liveAuth && !expired && <span className="qr-countdown">{secondsLeft}s</span>}
                    </p>
                    <p className="qr-desc">
                      {liveAuth
                        ? liveQrDesc
                        : '演示环境不连接真实网易云账号。点击下方按钮，即可模拟一次扫码确认并进入体验。'}
                    </p>
                    {liveAuth ? (
                      <div className="qr-actions">
                        {(qrStatus === 'waiting' || qrStatus === 'scanned' || qrStatus === 'loading') && (
                          <span className="qr-live-status" aria-live="polite">
                            {qrStatus === 'scanned' ? '已扫码，等待手机确认…' : qrStatus === 'loading' ? '正在连接登录服务…' : '等待扫码…'}
                          </span>
                        )}
                        <button
                          type="button"
                          className="btn btn--text btn--sm"
                          onClick={handleRefreshQr}
                          disabled={qrStatus === 'loading'}
                        >
                          <Icon name="refresh" size={15} />
                          刷新二维码
                        </button>
                      </div>
                    ) : (
                      <div className="qr-actions">
                        <button
                          type="button"
                          className="btn btn--filled btn--lg qr-scan-btn"
                          onClick={handleMockScan}
                          disabled={expired || scanning}
                        >
                          {scanning ? <span className="spinner spinner--dark" aria-hidden="true" /> : <Icon name="qrCode" size={19} />}
                          {scanning ? '正在确认登录…' : '模拟扫码并登录'}
                        </button>
                        <button
                          type="button"
                          className="btn btn--text btn--sm"
                          onClick={handleRefreshQr}
                          disabled={scanning}
                        >
                          <Icon name="refresh" size={15} />
                          换个二维码
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : method === 'phone' ? (
                <form className="phone-form" role="tabpanel" onSubmit={handlePhoneSubmit} noValidate>
                  <div className="login-mode-switch" role="tablist" aria-label="手机号登录方式">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={phoneMode === 'password'}
                      className={cx('login-mode-option', phoneMode === 'password' && 'is-active')}
                      onClick={() => {
                        setPhoneMode('password');
                        setCaptchaError(null);
                      }}
                    >
                      密码登录
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={phoneMode === 'captcha'}
                      className={cx('login-mode-option', phoneMode === 'captcha' && 'is-active')}
                      onClick={() => {
                        setPhoneMode('captcha');
                        setPasswordError(null);
                      }}
                    >
                      验证码登录
                    </button>
                  </div>
                  <label className="field">
                    <span className="field-label">手机号</span>
                    <input
                      className={cx('text-field', phoneError && 'has-error')}
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={11}
                      value={phone}
                      placeholder="请输入 11 位手机号"
                      onChange={(event) => {
                        setPhone(event.target.value.replace(/\D/g, '').slice(0, 11));
                        if (phoneError) setPhoneError(null);
                      }}
                    />
                    {phoneError && (
                      <span className="field-error" role="alert">
                        {phoneError}
                      </span>
                    )}
                  </label>
                  {phoneMode === 'password' ? (
                    <label className="field">
                      <span className="field-label">密码</span>
                      <input
                        className={cx('text-field', passwordError && 'has-error')}
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        placeholder="请输入不少于 6 位的密码"
                        onChange={(event) => {
                          setPassword(event.target.value);
                          if (passwordError) setPasswordError(null);
                        }}
                      />
                      {passwordError && (
                        <span className="field-error" role="alert">
                          {passwordError}
                        </span>
                      )}
                    </label>
                  ) : (
                    <label className="field">
                      <span className="field-label">短信验证码</span>
                      <div className="captcha-row">
                        <input
                          className={cx('text-field', captchaError && 'has-error')}
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={captcha}
                          placeholder="请输入 4-6 位验证码"
                          onChange={(event) => {
                            setCaptcha(event.target.value.replace(/\D/g, '').slice(0, 6));
                            if (captchaError) setCaptchaError(null);
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn--tonal captcha-send-btn"
                          onClick={() => void handleSendCaptcha()}
                          disabled={sendingCaptcha || captchaCountdown > 0}
                        >
                          {sendingCaptcha
                            ? '发送中…'
                            : captchaCountdown > 0
                              ? `${captchaCountdown}s 后重发`
                              : '发送验证码'}
                        </button>
                      </div>
                      {captchaError && (
                        <span className="field-error" role="alert">
                          {captchaError}
                        </span>
                      )}
                      {captchaHint && <span className="field-hint">{captchaHint}</span>}
                    </label>
                  )}
                  {liveAuth ? (
                    <p className="phone-hint">
                      {phoneMode === 'captcha'
                        ? '将调用 /captcha/sent 发送验证码，并通过 /login/cellphone?captcha= 登录，Cookie 仅保存在本机。'
                        : '将调用已配置的网易云 API 服务（/login/cellphone）登录，Cookie 仅保存在本机。'}
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => {
                          setLiveFallback(true);
                          setPhoneError(null);
                          setCaptchaError(null);
                          toast.info('已切换为演示登录');
                        }}
                      >
                        改用演示登录
                      </button>
                    </p>
                  ) : (
                    <p className="phone-hint">
                      {phoneMode === 'captcha'
                        ? '演示模式：验证码固定提示为 123456，不会发送真实短信。'
                        : '演示模式：不会发送验证码，也不会连接真实账号。'}
                      {phoneMode === 'password' && (
                        <button type="button" className="inline-link-btn" onClick={fillDemoAccount}>
                          填入演示账号
                        </button>
                      )}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="btn btn--filled btn--lg phone-submit-btn"
                    disabled={phoneLoading}
                  >
                    {phoneLoading ? (
                      <span className="spinner spinner--dark" aria-hidden="true" />
                    ) : (
                      <Icon name="login" size={19} />
                    )}
                    {phoneLoading ? '正在登录…' : '登录'}
                  </button>
                </form>
              ) : (
                <form className="phone-form email-form" role="tabpanel" onSubmit={handleEmailSubmit} noValidate>
                  <label className="field">
                    <span className="field-label">网易邮箱</span>
                    <input
                      className={cx('text-field', emailError && 'has-error')}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={email}
                      placeholder="name@163.com"
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (emailError) setEmailError(null);
                      }}
                    />
                    {emailError && (
                      <span className="field-error" role="alert">
                        {emailError}
                      </span>
                    )}
                  </label>
                  <label className="field">
                    <span className="field-label">密码</span>
                    <input
                      className={cx('text-field', emailPasswordError && 'has-error')}
                      type="password"
                      autoComplete="current-password"
                      value={emailPassword}
                      placeholder="请输入邮箱密码"
                      onChange={(event) => {
                        setEmailPassword(event.target.value);
                        if (emailPasswordError) setEmailPasswordError(null);
                      }}
                    />
                    {emailPasswordError && (
                      <span className="field-error" role="alert">
                        {emailPasswordError}
                      </span>
                    )}
                  </label>
                  {liveAuth ? (
                    <p className="phone-hint">
                      将调用 /login?email=&amp;password= 登录网易邮箱账号，Cookie 仅保存在本机。
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => {
                          setLiveFallback(true);
                          setEmailError(null);
                          toast.info('已切换为演示登录');
                        }}
                      >
                        改用演示登录
                      </button>
                    </p>
                  ) : (
                    <p className="phone-hint">演示模式：邮箱仅做格式校验，不会连接真实邮箱账号。</p>
                  )}
                  <button
                    type="submit"
                    className="btn btn--filled btn--lg phone-submit-btn"
                    disabled={emailLoading}
                  >
                    {emailLoading ? (
                      <span className="spinner spinner--dark" aria-hidden="true" />
                    ) : (
                      <Icon name="mail" size={19} />
                    )}
                    {emailLoading ? '正在登录…' : '邮箱登录'}
                  </button>
                </form>
              )}

              <div className="login-guest-row">
                <button
                  type="button"
                  className="btn btn--text btn--sm login-guest-btn"
                  onClick={() => void handleGuestLogin()}
                  disabled={guestLoading}
                >
                  <Icon name={guestLoading ? 'refresh' : 'person'} size={16} className={guestLoading ? 'spin' : undefined} />
                  {guestLoading ? '正在进入游客模式…' : '游客体验（不登录）'}
                </button>
              </div>

              <p className="login-terms">
                登录即表示你同意 <strong>《用户协议》</strong> 与 <strong>《隐私政策》</strong>。
                {liveAuth
                  ? '真实账号登录通过你配置的网易云 API 服务完成，Cookie 仅保存在本机。'
                  : '当前为演示版本，所有操作仅在本机生效。'}
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
