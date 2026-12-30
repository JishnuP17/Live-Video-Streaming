import React, { useEffect, useRef, useState } from 'react';

const WEBSOCKET_URL = 'wss://live-video-streaming-vlam.onrender.com/video';
const BACKEND_STATUS_URL = 'https://live-video-streaming-vlam.onrender.com/status';
const FRAME_INTERVAL_MS = 100;

function StatusPill({ label, value, active }) {
  return (
    <div className="status-pill">
      <span className={`status-dot ${active ? 'is-active' : ''}`} aria-hidden="true" />
      <span className="status-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function App() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const socketRef = useRef(null);
  const frameTimerRef = useRef(null);
  const sessionRef = useRef(0);
  const encodingFrameRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('Disconnected');
  const [framesSent, setFramesSent] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');

  function stopFrameLoop() {
    if (frameTimerRef.current !== null) {
      window.clearInterval(frameTimerRef.current);
      frameTimerRef.current = null;
    }
    encodingFrameRef.current = false;
  }

  function startFrameLoop(socket, sessionId) {
    stopFrameLoop();
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const context = canvas.getContext('2d');
    if (!context) {
      setErrorMessage('This browser could not create a canvas context.');
      return;
    }

    frameTimerRef.current = window.setInterval(() => {
      if (sessionRef.current !== sessionId || socketRef.current !== socket || socket.readyState !== WebSocket.OPEN) return;
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) return;
      if (encodingFrameRef.current) return;

      encodingFrameRef.current = true;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        encodingFrameRef.current = false;
        if (!blob || sessionRef.current !== sessionId || socketRef.current !== socket || socket.readyState !== WebSocket.OPEN) return;
        try {
          socket.send(blob);
          setFramesSent((count) => count + 1);
        } catch {
          setErrorMessage('A video frame could not be sent. Check the WebSocket connection.');
        }
      }, 'image/jpeg', 0.8);
    }, FRAME_INTERVAL_MS);
  }

  async function startCamera() {
    if (cameraStarting || cameraActive) return;
    const sessionId = ++sessionRef.current;
    setCameraStarting(true);
    setErrorMessage('');
    setFramesSent(0);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('Camera access is not available. Use a supported browser over HTTPS or localhost.');
      setCameraStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (sessionRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (sessionRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCameraActive(true);
      setCameraStarting(false);

      setConnectionStatus('Waking backend');
      try {
        const response = await fetch(BACKEND_STATUS_URL, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}`);
      } catch {
        if (sessionRef.current !== sessionId) return;
        setConnectionStatus('Error');
        setErrorMessage('Could not reach the hosted backend. Check your internet connection and try again.');
        return;
      }

      if (sessionRef.current !== sessionId) return;
      setConnectionStatus('Connecting');
      let socket;
      try {
        socket = new WebSocket(WEBSOCKET_URL);
      } catch {
        setConnectionStatus('Disconnected');
        setErrorMessage(`Could not create a WebSocket connection to ${WEBSOCKET_URL}.`);
        return;
      }

      socketRef.current = socket;
      socket.binaryType = 'blob';
      socket.onopen = () => {
        if (sessionRef.current !== sessionId || socketRef.current !== socket) return;
        setConnectionStatus('Connected');
        startFrameLoop(socket, sessionId);
      };
      socket.onerror = () => {
        if (sessionRef.current !== sessionId || socketRef.current !== socket) return;
        setConnectionStatus('Error');
        setErrorMessage('WebSocket connection failed. Check that the FastAPI server is running.');
      };
      socket.onclose = () => {
        if (sessionRef.current !== sessionId || socketRef.current !== socket) return;
        stopFrameLoop();
        socketRef.current = null;
        setConnectionStatus('Disconnected');
        setErrorMessage('WebSocket disconnected. The camera is still active; stop and start to reconnect.');
      };
    } catch (error) {
      if (sessionRef.current !== sessionId) return;
      setCameraStarting(false);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      const messages = {
        NotAllowedError: 'Camera permission was denied. Allow camera access in your browser settings and try again.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'The camera is already in use or could not be opened.',
        OverconstrainedError: 'The camera cannot meet the requested settings.',
      };
      setErrorMessage(messages[error?.name] || `Could not start the camera: ${error?.message || 'unknown error'}`);
    }
  }

  function stopCamera() {
    sessionRef.current += 1;
    stopFrameLoop();

    if (socketRef.current) {
      const socket = socketRef.current;
      socketRef.current = null;
      socket.onopen = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
    setCameraStarting(false);
    setConnectionStatus('Disconnected');
  }

  useEffect(() => () => {
    sessionRef.current += 1;
    stopFrameLoop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (socketRef.current && (socketRef.current.readyState === WebSocket.OPEN || socketRef.current.readyState === WebSocket.CONNECTING)) {
      socketRef.current.close();
    }
  }, []);

  const connectionActive = connectionStatus === 'Connected';

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Live Video Streaming home">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          <span>Live<span className="brand-light">stream</span></span>
        </a>
        <div className="topbar-note"><span className="secure-icon" aria-hidden="true">S</span> Camera stays on this device</div>
      </header>

      <section className="dashboard" id="top">
        <div className="intro-row">
          <div>
            <div className="eyebrow"><span /> CAMERA WORKSPACE</div>
            <h1>Live Video <span>Streaming</span></h1>
            <p className="subtitle">A clear view of your camera and stream connection.</p>
          </div>
          <div className="live-tag"><span className={cameraActive ? 'pulse active' : 'pulse'} />{cameraActive ? 'SESSION ACTIVE' : 'READY TO START'}</div>
        </div>

        <div className="workspace-grid">
          <section className="preview-card" aria-label="Camera preview">
            <div className="preview-topline">
              <div className="preview-title"><span className="camera-icon" aria-hidden="true">●</span><span>Camera preview</span></div>
              <div className={`preview-state ${cameraActive ? 'active-text' : ''}`}><span />{cameraActive ? 'LIVE' : 'STANDBY'}</div>
            </div>
            <div className={`video-stage ${cameraActive ? 'camera-on' : ''}`}>
              <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera feed" />
              {!cameraActive && (
                <div className="empty-state">
                  <div className="camera-illustration"><span className="camera-body"><i /></span><span className="camera-spark spark-one" /><span className="camera-spark spark-two" /></div>
                  <h2>Your preview will appear here</h2>
                  <p>Start your camera to see the live feed.</p>
                </div>
              )}
              {cameraActive && <div className="video-live-badge"><span /> LIVE</div>}
              <div className="video-corner corner-tl" /><div className="video-corner corner-br" />
            </div>
            <div className="preview-footer"><span><i className="small-indicator" />{cameraActive ? 'Camera feed is active' : 'Camera is not sharing'}</span><span className="resolution">LIVE PREVIEW</span></div>
          </section>

          <aside className="control-column">
            <section className="control-card">
              <div className="section-heading"><div><div className="eyebrow">CONTROLS</div><h2>Stream controls</h2></div><span className="settings-symbol" aria-hidden="true">SET</span></div>
              <p className="card-copy">Manage your camera and connection.</p>
              <div className="button-stack">
                <button className="start-button" onClick={startCamera} disabled={cameraActive || cameraStarting}><span className="button-camera" aria-hidden="true">●</span>{cameraStarting ? 'Starting camera...' : 'Start camera'}<span className="button-arrow" aria-hidden="true">+</span></button>
                <button className="stop-button" onClick={stopCamera} disabled={!cameraActive}><span className="stop-square" aria-hidden="true" />Stop camera</button>
              </div>
              <div className="divider" />
              <div className="control-hint"><span className="hint-icon">i</span><span>Your browser may ask for camera permission when you start.</span></div>
            </section>

            <section className="status-card">
              <div className="section-heading compact"><div><div className="eyebrow">OVERVIEW</div><h2>Session status</h2></div><span className="more-dots" aria-hidden="true">...</span></div>
              <div className="status-list">
                <StatusPill label="Camera" value={cameraActive ? 'Active' : 'Stopped'} active={cameraActive} />
                <StatusPill label="Connection" value={connectionStatus} active={connectionActive} />
                <div className="status-pill counter-pill"><span className="counter-icon" aria-hidden="true">#</span><span className="status-label">Frames sent</span><strong>{framesSent.toLocaleString()}</strong></div>
              </div>
              <div className="endpoint-box"><span className="endpoint-label">WEBSOCKET ENDPOINT</span><code>{WEBSOCKET_URL}</code></div>
            </section>
          </aside>
        </div>

        {errorMessage && <div className="error-banner" role="alert"><span className="error-mark">!</span><span>{errorMessage}</span><button onClick={() => setErrorMessage('')} aria-label="Dismiss message">×</button></div>}

        <footer className="page-footer"><span><span className="footer-dot" /> LOCAL CAMERA SESSION</span><span>Frames are sent only while the connection is open.</span></footer>
      </section>
      <canvas ref={canvasRef} className="capture-canvas" aria-hidden="true" />
    </main>
  );
}

export default App;
