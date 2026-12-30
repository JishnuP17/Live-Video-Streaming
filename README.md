# Live Video Streaming

A learning project that captures a browser camera feed, sends JPEG frames to a FastAPI backend over WebSocket, and keeps the latest frame in memory.

## Project layout

```text
Internship Video_streaming/
|-- Frontend/
|   |-- src/
|   |   |-- App.jsx
|   |   |-- App.css
|   |   `-- main.jsx
|   |-- index.html
|   `-- package.json
|-- Backend/
|   |-- main.py
|   `-- requirements.txt
`-- README.md
```

The existing folder capitalization is retained. Windows paths are case-insensitive.

## Hosted application

- Frontend: <https://streaming-hg2tkf1r6-jishnup17.vercel.app/>
- Backend status: <https://live-video-streaming-vlam.onrender.com/status>
- Latest received frame: <https://live-video-streaming-vlam.onrender.com/latest.jpg>
- WebSocket: `wss://live-video-streaming-vlam.onrender.com/video`

The frontend's **Start Camera** action first requests the backend `/status` URL. This HTTP request acts as a wake-up trigger for a sleeping free-tier backend. The UI shows **Waking backend** while it waits, then opens the WebSocket. The first start after an idle period can take longer while the service starts.

## Run locally

### Start the backend

Open a terminal in the project folder and run:

```powershell
cd Backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

The backend is then available at `http://localhost:8000`. Keep the terminal open.

### Start the frontend

Open a second terminal in the project folder and run:

```powershell
cd Frontend
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

The frontend currently targets the hosted Render backend. To use the local backend instead, edit the two constants near the top of `Frontend/src/App.jsx`:

```js
const WEBSOCKET_URL = 'ws://localhost:8000/video';
const BACKEND_STATUS_URL = 'http://localhost:8000/status';
```

Save the file and Vite will reload the frontend.

## How the application works

React renders the dashboard and keeps camera, connection, error, and sent-frame information visible. `useState` updates the UI. `useRef` holds the video element, Canvas, camera stream, WebSocket, timer, and session number without causing a render for every internal change.

When Start is clicked, `startCamera()` calls `navigator.mediaDevices.getUserMedia({ video: true, audio: false })`. The browser asks for camera permission and returns a `MediaStream` containing the live camera track. The app assigns that stream to the video element's `srcObject`, which displays the live feed. Camera access requires HTTPS or localhost.

Next, `startCamera()` fetches the backend status URL as a wake-up trigger. It then opens the WebSocket. The WebSocket is a long-lived connection, so the browser does not need to make a separate HTTP request for every frame. The frontend waits for the socket's `open` event before starting the capture loop.

Every 100 milliseconds, the capture loop checks that its session is current, the socket is open, and no other frame is being encoded. Canvas `drawImage(video, ...)` copies the current video image to a hidden Canvas. `canvas.toBlob(..., 'image/jpeg', 0.8)` encodes the image as JPEG binary data. `socket.send(blob)` sends it, and the frontend increments its sent-frame counter.

In `Backend/main.py`, FastAPI's `receive_video()` accepts the WebSocket at `/video` and waits for binary frames with `receive_bytes()`. It increments a total counter, stores the newest frame in memory, and logs each received frame. `get_status()` serves `/status` with connection state, received-frame count, and latest-frame availability. `get_latest_frame()` serves `/latest.jpg`, returning HTTP 404 until a frame has arrived.

When Stop is clicked, the app invalidates the current session, clears the capture timer, closes the WebSocket, stops all camera tracks, and clears the video preview. Starting again creates a new camera stream and WebSocket. The backend frame total continues across connections, but resets when the backend process restarts.

## Verify that frames reach the backend

1. Open the hosted frontend or run it locally using the instructions above.
2. Click **Start camera** and allow camera access.
3. Wait for the connection to show **Connected**. The **Frames sent** number should increase.
4. Open `/status` and confirm `stream_active` is true and `total_frames_received` increases as you refresh.
5. Open `/latest.jpg` to view the most recent frame stored by the backend.
6. Click **Stop camera**. The preview clears, the connection disconnects, and the backend frame count stops increasing. `/status` should show `stream_active: false`.
7. Start the camera again. The WebSocket should reconnect and the backend total should continue increasing.

The browser counter tracks successful `WebSocket.send()` calls. `/status` independently confirms frames received by FastAPI. On Render, backend logs are also available in the service dashboard.
