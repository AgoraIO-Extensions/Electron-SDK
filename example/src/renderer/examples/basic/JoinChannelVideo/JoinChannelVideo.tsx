import {
  ChannelProfileType,
  ClientRoleType,
  ErrorCodeType,
  IRtcEngine,
  IRtcEngineEventHandler,
  LocalAudioStats,
  LocalVideoStats,
  LocalVideoStreamReason,
  LocalVideoStreamState,
  QualityType,
  RemoteAudioStats,
  RemoteVideoStats,
  RtcConnection,
  RtcStats,
  UserOfflineReasonType,
  VideoCanvas,
  VideoSourceType,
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
  AgoraView,
  RtcSurfaceView,
} from '../../../components/ui';
import Config from '../../../config/agora.config';
import { arrayToItems } from '../../../utils';
import { askMediaAccess } from '../../../utils/permissions';

const videoElementKey = 'electron.video.render.enable_video_element';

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
  children: ReactNode;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<string>();

  useEffect(() => {
    const view = surface.current;
    if (!view) return;

    const updateRenderer = () => {
      const element = view.querySelector('video, canvas');
      setRenderer(element ? `<${element.localName}>` : undefined);
    };
    const observer = new MutationObserver(updateRenderer);
    observer.observe(view, { childList: true, subtree: true });
    updateRenderer();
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
  rendererTestMode: boolean;
  videoElementEnabled: boolean;
  writeResult?: number;
  readOutput?: string;
  selectedUser?: number;
  lastmileDelay?: number;
  videoSentBitrate?: number;
  encodedFrameWidth?: number;
  encodedFrameHeight?: number;
  encoderOutputFrameRate?: number;
  audioSentBitrate?: number;
  cpuAppUsage?: number;
  cpuTotalUsage?: number;
  txPacketLossRate?: number;
  remoteUserStatsList: Map<
    number,
    { remoteVideoStats: RemoteVideoStats; remoteAudioStats: RemoteAudioStats }
  >;
}

export default class JoinChannelVideo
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
      remoteUserStatsList: new Map(),
      encodedFrameWidth: 0,
      encodedFrameHeight: 0,
      encoderOutputFrameRate: 0,
      lastmileDelay: 0,
      videoSentBitrate: 0,
      audioSentBitrate: 0,
      cpuAppUsage: 0,
      cpuTotalUsage: 0,
      txPacketLossRate: 0,
      startPreview: false,
      initializeResult: undefined,
      rendererTestMode: false,
      videoElementEnabled: false,
    };
  }

  /**
   * Step 1: initRtcEngine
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
      // Should use ChannelProfileLiveBroadcasting on most of cases
      channelProfile: ChannelProfileType.ChannelProfileLiveBroadcasting,
    });
    if (result !== 0) {
      this.error('initialize failed', result);
      this.setState({ initializeResult: result });
      return;
    }
    engine.registerEventHandler(this);

    // Need granted the microphone and camera permission
    await askMediaAccess(['microphone', 'camera']);
    if (this.engine !== engine) return;

    // Need to enable video on this case
    // If you only call `enableAudio`, only relay the audio stream to the target channel
    engine.enableVideo();

    this.setState({ initializeResult: result });
    if (!this.state.rendererTestMode) {
      this.startVideoViews();
    }
  }

  /**
   * Step 2: joinChannel
   */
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

    // start joining channel
    // 1. Users can only see each other after they join the
    // same channel successfully using the same app id.
    // 2. If app certificate is turned on at dashboard, token is needed
    // when joining channel. The channel name and uid used to calculate
    // the token has to match the ones used for channel join
    this.engine?.joinChannel(token, channelId, uid, {
      // Make myself as the broadcaster to send stream to remote
      clientRoleType: ClientRoleType.ClientRoleBroadcaster,
    });
  }

  /**
   * Step 3: leaveChannel
   */
  protected leaveChannel() {
    this.engine?.leaveChannel();
  }

  /**
   * Step 4: releaseRtcEngine
   */
  protected releaseRtcEngine(sync?: boolean) {
    this.engine?.unregisterEventHandler(this);
    this.engine?.release(sync);
    this.engine = undefined;
  }

  private resetForRendererTest = () => {
    // Remove the mounted surfaces before releasing the engine and its renderer cache.
    this.setState(
      {
        ...this.createState(),
        channelId: this.state.channelId,
        rendererTestMode: true,
        videoElementEnabled: this.state.videoElementEnabled,
        writeResult: undefined,
        readOutput: undefined,
        selectedUser: undefined,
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
    const { initializeResult, rendererTestMode } = this.state;
    this.info('onLeaveChannel', 'connection', connection, 'stats', stats);
    if (rendererTestMode) {
      this.setState({
        joinChannelSuccess: false,
        remoteUsers: [],
        remoteUserStatsList: new Map(),
        selectedUser: undefined,
      });
    } else {
      this.setState({ ...this.createState(), initializeResult });
    }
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

  onVideoDeviceStateChanged(
    deviceId: string,
    deviceType: number,
    deviceState: number
  ) {
    this.info(
      'onVideoDeviceStateChanged',
      'deviceId',
      deviceId,
      'deviceType',
      deviceType,
      'deviceState',
      deviceState
    );
  }

  onLocalVideoStateChanged(
    source: VideoSourceType,
    state: LocalVideoStreamState,
    error: LocalVideoStreamReason
  ) {
    this.info(
      'onLocalVideoStateChanged',
      'source',
      source,
      'state',
      state,
      'error',
      error
    );
  }

  onRtcStats(connection: RtcConnection, stats: RtcStats): void {
    this.setState({
      lastmileDelay: stats.lastmileDelay,
      cpuAppUsage: stats.cpuAppUsage,
      cpuTotalUsage: stats.cpuTotalUsage,
      txPacketLossRate: stats.txPacketLossRate,
    });
  }

  onLocalVideoStats(connection: RtcConnection, stats: LocalVideoStats): void;
  onLocalVideoStats(
    connection: RtcConnection,
    sourceType: VideoSourceType,
    stats: LocalVideoStats
  ): void;
  onLocalVideoStats(
    connection: RtcConnection,
    sourceTypeOrStats: VideoSourceType | LocalVideoStats,
    stats?: LocalVideoStats
  ): void {
    void connection;
    const localVideoStats =
      stats ?? (sourceTypeOrStats as LocalVideoStats | undefined);
    this.setState({
      videoSentBitrate: localVideoStats?.sentBitrate,
      encodedFrameWidth: localVideoStats?.encodedFrameWidth,
      encodedFrameHeight: localVideoStats?.encodedFrameHeight,
      encoderOutputFrameRate: localVideoStats?.encoderOutputFrameRate,
    });
  }

  onLocalAudioStats(connection: RtcConnection, stats: LocalAudioStats): void {
    this.setState({
      audioSentBitrate: stats.sentBitrate,
    });
  }

  onRemoteVideoStats(connection: RtcConnection, stats: RemoteVideoStats): void {
    const { remoteUserStatsList } = this.state;
    if (stats.uid) {
      remoteUserStatsList.set(stats.uid, {
        remoteVideoStats: stats,
        remoteAudioStats:
          remoteUserStatsList.get(stats.uid)?.remoteAudioStats || {},
      });
    }
  }

  onRemoteAudioStats(connection: RtcConnection, stats: RemoteAudioStats): void {
    const { remoteUserStatsList } = this.state;
    if (stats.uid) {
      remoteUserStatsList.set(stats.uid, {
        remoteVideoStats:
          remoteUserStatsList.get(stats.uid)?.remoteVideoStats || {},
        remoteAudioStats: stats,
      });
    }
  }

  protected renderUsers(): ReactElement | undefined {
    if (this.state.rendererTestMode && !this.state.startPreview) {
      return undefined;
    }
    return super.renderUsers();
  }

  protected renderVideo(user: VideoCanvas): ReactElement | undefined {
    const {
      joinChannelSuccess,
      encodedFrameWidth,
      encodedFrameHeight,
      encoderOutputFrameRate,
      remoteUserStatsList,
      lastmileDelay,
      videoSentBitrate,
      audioSentBitrate,
      cpuAppUsage,
      cpuTotalUsage,
      txPacketLossRate,
    } = this.state;
    return (
      <VideoView canvas={user}>
        {joinChannelSuccess && user.sourceType === 0 && (
          <div className="status-bar">
            <p>
              {encodedFrameWidth}x{encodedFrameHeight},{encoderOutputFrameRate}
              fps
            </p>
            <p>LM Delay: {lastmileDelay}ms</p>
            <p>VSend: {videoSentBitrate}kbps</p>
            <p>ASend: {audioSentBitrate}kbps</p>
            <p>
              CPU: {cpuAppUsage}%/{cpuTotalUsage}%
            </p>
            <p>Send Loss: {txPacketLossRate}%</p>
          </div>
        )}
        {joinChannelSuccess && user.sourceType != 0 && user.uid && (
          <div className="status-bar">
            <p>
              VRecv:{' '}
              {
                remoteUserStatsList.get(user.uid)?.remoteVideoStats
                  .receivedBitrate
              }
              kbps
            </p>
            <p>
              ARecv:{' '}
              {
                remoteUserStatsList.get(user.uid)?.remoteAudioStats
                  .receivedBitrate
              }
              kbps
            </p>
            <p>
              VLoss:{' '}
              {
                remoteUserStatsList.get(user.uid)?.remoteVideoStats
                  .packetLossRate
              }
              %
            </p>
            <p>
              ALoss:{' '}
              {
                remoteUserStatsList.get(user.uid)?.remoteAudioStats
                  .audioLossRate
              }
              %
            </p>
            <p>
              AQuality:{' '}
              {
                QualityType[
                  remoteUserStatsList.get(user.uid)?.remoteAudioStats.quality!
                ]
              }
            </p>
          </div>
        )}
      </VideoView>
    );
  }

  protected renderConfiguration(): ReactElement | undefined {
    const {
      initializeResult,
      rendererTestMode,
      startPreview,
      videoElementEnabled,
      writeResult,
      readOutput,
      joinChannelSuccess,
      remoteUsers,
      selectedUser,
    } = this.state;
    const engineReady = initializeResult === 0;
    return (
      <>
        <AgoraDivider>Video renderer test (internal only)</AgoraDivider>
        <AgoraText>
          After changing the parameter, release and reinitialize before creating
          video views. Reset for renderer test starts an engine without views.
        </AgoraText>
        <AgoraButton
          title="Reset for renderer test"
          disabled={initializeResult === undefined}
          onPress={this.resetForRendererTest}
        />
        {rendererTestMode && (
          <AgoraText aria-live="polite">
            {engineReady
              ? 'Engine initialized'
              : initializeResult === undefined
              ? 'Initializing engine'
              : `initialize returned ${initializeResult}`}
            {joinChannelSuccess && ' · Channel joined'}
          </AgoraText>
        )}
        <AgoraSwitch
          title="Enable <video>"
          value={videoElementEnabled}
          onValueChange={(videoElementEnabled) =>
            this.setState({ videoElementEnabled })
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
        {rendererTestMode && (
          <AgoraButton
            title="Start preview and show views"
            disabled={!engineReady || startPreview}
            onPress={this.startVideoViews}
          />
        )}
        {joinChannelSuccess ? (
          <>
            <AgoraDropdown
              title={'Append renderer to remote users'}
              items={arrayToItems(Array.from(new Set(remoteUsers)))}
              value={selectedUser}
              onValueChange={(value) => {
                this.setState({ selectedUser: value });
              }}
            />
            <AgoraView>
              <AgoraButton
                title="Add"
                onPress={() => {
                  if (selectedUser !== undefined) {
                    this.setState((prev) => {
                      return {
                        remoteUsers: [...prev.remoteUsers, selectedUser],
                      };
                    });
                  }
                }}
              />
              <AgoraButton
                title="Remove"
                onPress={() => {
                  if (selectedUser !== undefined) {
                    this.setState((prev) => {
                      const predicate = (it: number) => it === selectedUser;
                      const firstIndex = prev.remoteUsers.findIndex(predicate);
                      const lastIndex =
                        prev.remoteUsers.findLastIndex(predicate);
                      if (firstIndex !== lastIndex) {
                        prev.remoteUsers.splice(lastIndex, 1);
                      }
                      return {
                        remoteUsers: prev.remoteUsers,
                      };
                    });
                  }
                }}
              />
            </AgoraView>
          </>
        ) : undefined}
      </>
    );
  }
}
