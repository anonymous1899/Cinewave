export type OrientationDriver<T> = {
  capture: () => Promise<T>;
  landscape: () => Promise<void>;
  portrait: () => Promise<void>;
  restore: (previous: T) => Promise<void>;
};

// Serialize transitions so an earlier asynchronous enter cannot undo exit or cleanup.
export class PlayerOrientationSession<T> {
  private previous: Promise<T>;
  private pending: Promise<void> = Promise.resolve();
  private disposed = false;
  private driver: OrientationDriver<T>;
  constructor(driver: OrientationDriver<T>) {
    this.driver = driver;
    this.previous = driver.capture();
    // Capture failures must not become unhandled rejections while the player loads.
    void this.previous.catch(() => {});
  }
  change(fullscreen: boolean): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const task = this.pending.then(async () => {
      await this.previous;
      if (this.disposed) return;
      await (fullscreen ? this.driver.landscape() : this.driver.portrait());
    });
    this.pending = task.catch(() => {});
    return task;
  }
  dispose(): Promise<void> {
    if (this.disposed) return this.pending;
    this.disposed = true;
    const task = this.pending.then(async () => this.driver.restore(await this.previous));
    this.pending = task.catch(() => {});
    return task;
  }
}

export function fullscreenMessage(raw: string, token: string): boolean | null {
  if (raw.length > 512) return null;
  try {
    const value = JSON.parse(raw);
    return value.type === 'CINEWAVE_FULLSCREEN' && value.token === token && typeof value.active === 'boolean' ? value.active : null;
  } catch { return null; }
}

// Observe only our wrapper document. Fullscreen changes propagate to iframe ancestors;
// no cross-origin media inspection, player-method overrides or stream access is needed.
export function fullscreenBridge(token: string): string {
  return `(function(){
    var token=${JSON.stringify(token)}, last=null, nativeObserved=false;
    function emit(active){
      if(active!==last){last=active;window.ReactNativeWebView.postMessage(JSON.stringify({type:'CINEWAVE_FULLSCREEN',token:token,active:active}));}
    }
    function notify(){if(!nativeObserved)emit(!!(document.fullscreenElement||document.webkitFullscreenElement));}
    window.__cinewaveNativeFullscreen=function(active){nativeObserved=true;emit(!!active);};
    window.__cinewaveExitFullscreen=function(){
      var exit=document.exitFullscreen||document.webkitExitFullscreen;
      if(exit&&(document.fullscreenElement||document.webkitFullscreenElement)){
        var result=exit.call(document);if(result&&result.catch)result.catch(function(){});
      }
    };
    window.__cinewavePlayerResize=function(width,height){
      if(!(width>0&&height>0))return;
      var frame=document.getElementById('screen');
      document.documentElement.style.width=width+'px';document.documentElement.style.height=height+'px';
      document.documentElement.style.setProperty('--cinewave-player-width',width+'px');
      document.documentElement.style.setProperty('--cinewave-player-height',height+'px');
      document.body.style.width=width+'px';document.body.style.height=height+'px';
      if(frame){frame.style.width=width+'px';frame.style.height=height+'px';}
    };
    function fit(){window.__cinewavePlayerResize(window.innerWidth,window.innerHeight);}
    document.addEventListener('fullscreenchange',notify);
    document.addEventListener('webkitfullscreenchange',notify);
    window.addEventListener('resize',fit);window.addEventListener('orientationchange',fit);
    fit();
  })();true;`;
}
