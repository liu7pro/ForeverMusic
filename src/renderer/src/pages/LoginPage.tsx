import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { Cover } from '@/components/Cover';
import { Icon } from '@/components/Icon';
import { cx, initialsOf } from '@/lib/format';
import { publicAsset } from '@/lib/publicAsset';
import { navigate } from '@/lib/router';
import { toast } from '@/lib/toast';
import { useLibrary } from '@/store/library';

type LoginMethod = 'qr' | 'phone';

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

export function LoginPage() {
  const { state: library, actions } = useLibrary();
  const [method, setMethod] = useState<LoginMethod>('qr');
  const [qrSeed, setQrSeed] = useState(3);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [scanning, setScanning] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const scanTimer = useRef<number | null>(null);
  const user = library.user;

  useEffect(() => {
    if (user || method !== 'qr') return;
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
  }, [method, qrSeed, user]);

  useEffect(
    () => () => {
      if (scanTimer.current !== null) window.clearTimeout(scanTimer.current);
    },
    [],
  );

  const expired = secondsLeft <= 0;

  const handleRefreshQr = () => {
    setScanning(false);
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

  const handlePhoneSubmit = (event: FormEvent) => {
    event.preventDefault();
    let valid = true;
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setPhoneError('请输入 11 位有效手机号（演示环境不会发送短信）');
      valid = false;
    } else {
      setPhoneError(null);
    }
    if (password.length < 6) {
      setPasswordError('密码至少需要 6 位字符');
      valid = false;
    } else {
      setPasswordError(null);
    }
    if (!valid) return;
    const nickname = `听友 ${phone.slice(-4)}`;
    actions.login(nickname);
    setPassword('');
    toast.success(`登录成功，欢迎回来，${nickname}`);
  };

  const handleLogout = () => {
    actions.logout();
    setPhone('');
    setPassword('');
    setMethod('qr');
    toast.info('已退出登录');
  };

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
                当前为本地演示账号，登录状态与音乐库仅保存在这台设备。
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
                  手机号登录
                </button>
              </div>

              {method === 'qr' ? (
                <div className="qr-panel" role="tabpanel">
                  <div className={cx('qr-frame', expired && 'is-expired')}>
                    <QrArt seed={qrSeed} />
                    <span className="qr-center-mark" aria-hidden="true">
                      <BrandMark size={34} />
                    </span>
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
                      {expired ? '二维码已过期' : '使用演示扫码登录'}
                      {!expired && <span className="qr-countdown">{secondsLeft}s</span>}
                    </p>
                    <p className="qr-desc">
                      演示环境不连接真实网易云账号。点击下方按钮，即可模拟一次扫码确认并进入体验。
                    </p>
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
                  </div>
                </div>
              ) : (
                <form className="phone-form" role="tabpanel" onSubmit={handlePhoneSubmit} noValidate>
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
                  <p className="phone-hint">
                    演示模式：不会发送验证码，也不会连接真实账号。
                    <button type="button" className="inline-link-btn" onClick={fillDemoAccount}>
                      填入演示账号
                    </button>
                  </p>
                  <button type="submit" className="btn btn--filled btn--lg phone-submit-btn">
                    <Icon name="login" size={19} />
                    登录
                  </button>
                </form>
              )}

              <p className="login-terms">
                登录即表示你同意 <strong>《用户协议》</strong> 与 <strong>《隐私政策》</strong>。当前为演示版本，所有操作仅在本机生效。
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
