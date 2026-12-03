import {
  ChannelProfileType,
  ClientRoleType,
  ErrorCodeType,
  IRtcEngine,
  IRtcEngineEventHandler,
  RenderModeType,
  RtcConnection,
  RtcStats,
  UserOfflineReasonType,
  VideoCanvas,
  createAgoraRtcEngine,
} from 'agora-electron-sdk';
import React, {
  ReactElement,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  BaseComponent,
  BaseVideoComponentState,
} from '../../../components/BaseComponent';
import {
  AgoraButton,
  AgoraDivider,
  AgoraDropdown,
  AgoraSwitch,
  AgoraText,
  RtcSurfaceView,
} from '../../../components/ui';
import Config from '../../../config/agora.config';
import { enumToItems } from '../../../utils';
import { askMediaAccess } from '../../../utils/permissions';

/**
 * Internal test page for CSD-80880 (render views into <video>) and NMS-32110
 * (read native parameters with getParameters). Not a public sample.
 */

const videoElementKey = 'electron.video.render.enable_video_element';

// VideoCanvas.backgroundColor is RGBA: 0xRRGGBBAA, alpha in the low byte.
const backgroundColors = [
  { label: 'not set', value: -1 },
  { label: 'black 0x000000FF', value: 0x000000ff },
  { label: 'red 0xFF0000FF', value: 0xff0000ff },
  { label: 'green 0x00FF00FF', value: 0x00ff00ff },
  { label: 'blue 0x0000FFFF', value: 0x0000ffff },
  { label: 'transparent 0x00000000', value: 0x00000000 },
];

interface RendererTestEngine extends IRtcEngine {
  getParameters?(
    key: string,
    type: 'bool'
  ): { result: number; value?: boolean };
}

function VideoView({
  canvas,
  children,
}: {
  canvas: VideoCanvas;
  children?: ReactNode;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<string>();

  useEffect(() => {
    const view = surface.current;
    if (!view) return;
    const update = () => {
      const element = view.querySelector('video, canvas');
      setRenderer(element ? `<${element.localName}>` : undefined);
    };
    const observer = new MutationObserver(update);
    observer.observe(view, { childList: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className="video-view-container">
        <div ref={surface}>
          <RtcSurfaceView canvas={canvas} />
        </div>
        {children}
      </div>
      <AgoraText>Renderer {renderer ?? 'pending'}</AgoraText>
    </>
  );
}

interface State extends BaseVideoComponentState {
  initializeResult?: number;
  videoElementEnabled: boolean;
  writeResult?: number;
  readOutput?: string;
  renderMode: RenderModeType;
  backgroundColor: number;
}

export default class VideoRenderer
  extends BaseComponent<{}, State>
  implements IRtcEngineEventHandler
{
  protected createState(): State {
    return {
      appId: Config.appId,
      enableVideo: true,
      channelId: Config.channelId,
      token: Config.token,
      uid: Config.uid,
      joinChannelSuccess: false,
      remoteUsers: [],
      startPreview: false,
      initializeResult: undefined,
      videoElementEnabled: false,
      renderMode: RenderModeType.RenderModeHidden,
      backgroundColor: -1,
    };
  }

  /**
   * Initialize the engine without creating views, so the render parameter
   * set afterwards applies to the views created by "Start preview".
   */
  protected async initRtcEngine() {
    const { appId } = this.state;
    if (!appId) {
      this.error(`appId is invalid`);
      return;
    }
    const engine = createAgoraRtcEngine();
    this.engine = engine;
    const result = engine.initialize({
      appId,
      logConfig: { filePath: Config.logFilePath },
      channelProfile: ChannelProfileType.ChannelProfileLiveBroadcasting,
    });
    if (result !== 0) {
      this.error('initialize failed', result);
      this.setState({ initializeResult: result });
      return;
    }
    engine.registerEventHandler(this);
    await askMediaAccess(['microphone', 'camera']);
    if (this.engine !== engine) return;
    engine.enableVideo();
    this.setState({ initializeResult: result });
  }

  protected joinChannel() {
    const { channelId, token, uid, initializeResult } = this.state;
    if (initializeResult !== 0) return;
    if (!channelId) {
      this.error('channelId is invalid');
      return;
    }
    if (uid < 0) {
      this.error('uid is invalid');
      return;
    }
    this.engine?.joinChannel(token, channelId, uid, {
      clientRoleType: ClientRoleType.ClientRoleBroadcaster,
    });
  }

  protected leaveChannel() {
    this.engine?.leaveChannel();
  }

  protected releaseRtcEngine(sync?: boolean) {
    this.engine?.unregisterEventHandler(this);
    this.engine?.release(sync);
    this.engine = undefined;
  }

  /** release + initialize, keeping the page settings. Views are removed first. */
  private resetEngine = () => {
    const { channelId, videoElementEnabled, renderMode, backgroundColor } =
      this.state;
    this.setState(
      {
        ...this.createState(),
        channelId,
        videoElementEnabled,
        renderMode,
        backgroundColor,
      },
      () => {
        this.releaseRtcEngine(true);
        void this.initRtcEngine();
      }
    );
  };

  private startVideoViews = () => {
    const result = this.engine?.startPreview();
    if (result === 0) {
      this.setState({ startPreview: true });
    } else {
      this.error('startPreview failed', result);
    }
  };

  private writeVideoParameter = () => {
    const writeResult = this.engine?.setParameters(
      JSON.stringify({ [videoElementKey]: this.state.videoElementEnabled })
    );
    this.setState({ writeResult, readOutput: undefined });
  };

  private readVideoParameter = () => {
    const engine = this.engine as RendererTestEngine | undefined;
    const response = engine?.getParameters?.(videoElementKey, 'bool');
    this.setState({
      readOutput: response
        ? JSON.stringify(response)
        : 'This SDK build is missing getParameters.',
    });
  };

  onError(err: ErrorCodeType, msg: string) {
    super.onError(err, msg);
  }

  onJoinChannelSuccess(connection: RtcConnection, elapsed: number) {
    super.onJoinChannelSuccess(connection, elapsed);
  }

  onLeaveChannel(connection: RtcConnection, stats: RtcStats) {
    this.info('onLeaveChannel', 'connection', connection, 'stats', stats);
    this.setState({ joinChannelSuccess: false, remoteUsers: [] });
  }

  onUserJoined(connection: RtcConnection, remoteUid: number, elapsed: number) {
    super.onUserJoined(connection, remoteUid, elapsed);
  }

  onUserOffline(
    connection: RtcConnection,
    remoteUid: number,
    reason: UserOfflineReasonType
  ) {
    super.onUserOffline(connection, remoteUid, reason);
  }

  protected renderUsers(): ReactElement | undefined {
    if (!this.state.startPreview) return undefined;
    return super.renderUsers();
  }

  protected renderVideo(user: VideoCanvas): ReactElement | undefined {
    const { renderMode, backgroundColor } = this.state;
    const canvas: VideoCanvas = { ...user, renderMode };
    if (backgroundColor >= 0) canvas.backgroundColor = backgroundColor;
    return <VideoView canvas={canvas} />;
  }

  protected renderConfiguration(): ReactElement | undefined {
    const {
      initializeResult,
      joinChannelSuccess,
      startPreview,
      videoElementEnabled,
      writeResult,
      readOutput,
      renderMode,
      backgroundColor,
    } = this.state;
    const engineReady = initializeResult === 0;
    return (
      <>
        <AgoraText>
          Internal test page (CSD-80880 / NMS-32110). The render parameter is
          read when the first view is created; after changing it, reset the
          engine before starting preview.
        </AgoraText>
        <AgoraText aria-live="polite">
          {engineReady
            ? 'Engine initialized'
            : initializeResult === undefined
            ? 'Initializing engine'
            : `initialize returned ${initializeResult}`}
          {joinChannelSuccess && ' · Channel joined'}
        </AgoraText>
        <AgoraButton
          title="Reset engine (release + initialize)"
          disabled={initializeResult === undefined}
          onPress={this.resetEngine}
        />
        <AgoraDivider>Render parameter</AgoraDivider>
        <AgoraSwitch
          title="Enable <video>"
          value={videoElementEnabled}
          onValueChange={(value) =>
            this.setState({ videoElementEnabled: value })
          }
        />
        <AgoraButton
          title="Set video parameter"
          disabled={!engineReady}
          onPress={this.writeVideoParameter}
        />
        {writeResult !== undefined && (
          <AgoraText aria-live="polite">
            setParameters returned {writeResult}
          </AgoraText>
        )}
        <AgoraButton
          title="Read video parameter"
          disabled={!engineReady}
          onPress={this.readVideoParameter}
        />
        {readOutput && <AgoraText aria-live="polite">{readOutput}</AgoraText>}
        <AgoraButton
          title="Start preview and show views"
          disabled={!engineReady || startPreview}
          onPress={this.startVideoViews}
        />
        <AgoraDivider>View settings (apply to all views)</AgoraDivider>
        <AgoraDropdown
          title="renderMode"
          items={enumToItems(RenderModeType)}
          value={renderMode}
          onValueChange={(value) => this.setState({ renderMode: value })}
        />
        <AgoraDropdown
          title="backgroundColor"
          items={backgroundColors}
          value={backgroundColor}
          onValueChange={(value) => this.setState({ backgroundColor: value })}
        />
        <AgoraText>Click a view to toggle mirror.</AgoraText>
      </>
    );
  }
}
