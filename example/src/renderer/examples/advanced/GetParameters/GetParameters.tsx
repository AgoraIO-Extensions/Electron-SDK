import {
  ChannelProfileType,
  ClientRoleType,
  IRtcEngine,
  createAgoraRtcEngine,
} from 'agora-electron-sdk';
import { Input } from 'antd';
import React from 'react';

import {
  BaseAudioComponentState,
  BaseComponent,
} from '../../../components/BaseComponent';
import {
  AgoraButton,
  AgoraDivider,
  AgoraDropdown,
  AgoraText,
  AgoraTextInput,
} from '../../../components/ui';
import Config from '../../../config/agora.config';

const parameterTypes = [
  'bool',
  'int',
  'uint',
  'number',
  'string',
  'object',
  'array',
] as const;
type ParameterType = (typeof parameterTypes)[number];
const typeItems = parameterTypes.map((type) => ({ label: type, value: type }));

interface ReadResult {
  result: number;
  value?: unknown;
}

// This hidden API is available on the internal engine in test builds.
interface InternalRtcEngine extends IRtcEngine {
  getParameters?(key: string, type: ParameterType, args?: string): ReadResult;
}

interface State extends BaseAudioComponentState {
  initializeResult?: number;
  joinResult?: number;
  parameterKey: string;
  parameterType: ParameterType;
  args: string;
  writeJson: string;
  readOutput?: string;
  writeOutput?: string;
}

export default class GetParameters extends BaseComponent<{}, State> {
  protected createState(): State {
    return {
      appId: Config.appId,
      enableVideo: false,
      channelId: Config.channelId,
      token: Config.token,
      uid: Config.uid,
      joinChannelSuccess: false,
      remoteUsers: [],
      parameterKey: '',
      parameterType: 'bool',
      args: '',
      writeJson: '',
    };
  }

  protected initRtcEngine() {
    const { appId } = this.state;
    if (!appId) return;

    this.engine = createAgoraRtcEngine();
    const initializeResult = this.engine.initialize({
      appId,
      logConfig: { filePath: Config.logFilePath },
      channelProfile: ChannelProfileType.ChannelProfileLiveBroadcasting,
    });
    if (initializeResult === 0) {
      this.engine.registerEventHandler(this);
    }
    this.setState({ initializeResult });
  }

  protected joinChannel() {
    const { channelId, token, uid } = this.state;
    const joinResult = this.engine?.joinChannel(token, channelId.trim(), uid, {
      clientRoleType: ClientRoleType.ClientRoleAudience,
      autoSubscribeAudio: false,
      autoSubscribeVideo: false,
    });
    this.setState({ joinResult });
  }

  protected leaveChannel() {
    this.engine?.leaveChannel();
  }

  onLeaveChannel() {
    this.setState({ joinChannelSuccess: false, joinResult: undefined });
  }

  protected releaseRtcEngine() {
    this.engine?.unregisterEventHandler(this);
    this.engine?.release();
  }

  private readParameter = () => {
    const { parameterKey, parameterType, args } = this.state;
    const engine = this.engine as InternalRtcEngine | undefined;
    if (typeof engine?.getParameters !== 'function') {
      this.setState({
        readOutput: 'Use an SDK test build that includes getParameters.',
      });
      return;
    }
    const response = engine.getParameters(
      parameterKey.trim(),
      parameterType,
      parameterType === 'array' && args !== '' ? args : undefined
    );
    this.setState({ readOutput: JSON.stringify(response, null, 2) });
  };

  private writeParameters = () => {
    const { writeJson } = this.state;
    try {
      const parsed = JSON.parse(writeJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.setState({
          writeOutput: 'Enter a JSON object with parameter keys.',
        });
        return;
      }
    } catch {
      this.setState({ writeOutput: 'Enter valid JSON.' });
      return;
    }
    const result = this.engine?.setParameters(writeJson);
    this.setState({ writeOutput: `setParameters returned ${result}.` });
  };

  protected renderChannel() {
    const {
      appId,
      initializeResult,
      channelId,
      joinChannelSuccess,
      joinResult,
    } = this.state;
    if (!appId) return <AgoraText>Save an App ID in Setting.</AgoraText>;

    return (
      <>
        <AgoraText aria-live="polite">
          {initializeResult === 0
            ? 'Engine initialized'
            : `initialize result ${initializeResult ?? 'pending'}`}
        </AgoraText>
        <AgoraTextInput
          aria-label="Channel ID"
          placeholder="Channel ID"
          value={channelId}
          disabled={joinChannelSuccess}
          onChangeText={(channelId) => this.setState({ channelId })}
        />
        <AgoraButton
          title={joinChannelSuccess ? 'Leave Channel' : 'Join Channel'}
          disabled={initializeResult !== 0 || !channelId.trim()}
          onPress={() =>
            joinChannelSuccess ? this.leaveChannel() : this.joinChannel()
          }
        />
        <AgoraText aria-live="polite">
          {joinChannelSuccess
            ? 'Channel joined'
            : joinResult !== undefined && `joinChannel returned ${joinResult}.`}
        </AgoraText>
      </>
    );
  }

  protected renderConfiguration() {
    const {
      initializeResult,
      parameterKey,
      parameterType,
      args,
      writeJson,
      writeOutput,
    } = this.state;
    const initialized = initializeResult === 0;

    return (
      <>
        <AgoraText>Hidden SDK API for internal testing only.</AgoraText>
        <AgoraTextInput
          aria-label="Parameter key"
          placeholder="Parameter key"
          value={parameterKey}
          onChangeText={(parameterKey) => this.setState({ parameterKey })}
        />
        <AgoraDropdown
          title="Parameter type"
          items={typeItems}
          value={parameterType}
          onValueChange={(parameterType: ParameterType) =>
            this.setState({ parameterType })
          }
        />
        {parameterType === 'array' && (
          <AgoraTextInput
            aria-label="Optional args for array"
            placeholder="Optional args for array"
            value={args}
            onChangeText={(args) => this.setState({ args })}
          />
        )}
        <AgoraButton
          title="Read with getParameters"
          disabled={!initialized || !parameterKey.trim()}
          onPress={this.readParameter}
        />
        <AgoraDivider>setParameters</AgoraDivider>
        <Input.TextArea
          aria-label="setParameters JSON"
          placeholder='{"parameter.key": true}'
          rows={4}
          value={writeJson}
          onChange={(event) => this.setState({ writeJson: event.target.value })}
        />
        <AgoraButton
          title="Write with setParameters"
          disabled={!initialized || !writeJson.trim()}
          onPress={this.writeParameters}
        />
        <AgoraText aria-live="polite">{writeOutput}</AgoraText>
      </>
    );
  }

  protected renderUsers() {
    return (
      <section aria-label="getParameters response" aria-live="polite">
        <AgoraDivider>getParameters response</AgoraDivider>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {this.state.readOutput}
        </pre>
      </section>
    );
  }
}
