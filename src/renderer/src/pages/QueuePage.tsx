import { Icon } from '@/components/Icon';
import { QueuePanel } from '@/components/QueueSheet';
import { useOverlays } from '@/components/Overlays';
import { navigate } from '@/lib/router';
import { usePlayer } from '@/store/player';

export function QueuePage() {
  const hasSong = usePlayer((state) => Boolean(state.currentSong));
  const overlays = useOverlays();

  return (
    <div className="page queue-page">
      <header className="page-head">
        <div>
          <span className="page-kicker">PLAY QUEUE · 此刻与接下来</span>
          <h1 className="page-title">播放队列</h1>
          <p className="page-subtitle">管理正在播放与接下来要听的歌，随时调整顺序或移除。</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn--tonal" onClick={() => overlays.openQueueSheet()}>
            <Icon name="queueMusic" size={18} />
            侧边队列
          </button>
          <button
            type="button"
            className="btn btn--filled"
            onClick={() => navigate(hasSong ? '/player' : '/home')}
          >
            <Icon name={hasSong ? 'headphones' : 'home'} size={18} />
            {hasSong ? '打开播放页' : '去发现音乐'}
          </button>
        </div>
      </header>
      <QueuePanel variant="page" />
    </div>
  );
}
