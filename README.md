# Live Video Streaming

A small learning project that captures a browser camera feed, sends JPEG frames over a WebSocket, and keeps the latest frame in a FastAPI process's memory.

## Project layout

```text
Internship Video_streaming/
├── Frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   ├── index.html
│   └── package.json
├── Backend/
│   ├── main.py
│   └── requirements.txt
└── README.md
```

The folder names retain the capitalization already used in this workspace. On Windows, paths are case-insensitive.

## Start the backend

Open a terminal in the project folder, then run:

```powershell
cd Backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`. Keep this terminal open.

## Start the frontend

Open a second terminal in the project folder, then run:

```powershell
cd Frontend
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

## How the application works

React renders the dashboard and keeps the camera, connection, error, and sent-frame counter visible. `useState` updates the interface; `useRef` holds the video, canvas, camera stream, WebSocket, timer, and current session without causing a render for every internal change.

When Start is clicked, `startCamera` calls `navigator.mediaDevices.getUserMedia({ video: true, audio: false })`. The browser asks for permission and returns a `MediaStream`, which represents the live camera tracks. The stream is attached to the `<video>` element through `srcObject`, so the browser displays the live feed. Camera access generally requires HTTPS or localhost.

The frontend then opens `ws://localhost:8000/video`. The WebSocket is a long-lived, two-way connection. It avoids setting up a separate HTTP request for each frame. The frontend waits for the socket's `open` event before starting its frame timer.

Every 100 milliseconds, the frame loop checks that the same session and socket are still active. It uses Canvas `drawImage(video, ...)` to copy the current video image onto a hidden canvas. `canvas.toBlob(..., 'image/jpeg', 0.8)` encodes that image as JPEG binary data. If the socket is still open when encoding finishes, `socket.send(blob)` sends the bytes, and the frontend increments its sent-frame counter. Only one Canvas conversion runs at a time.

FastAPI accepts the WebSocket in `receive_video`. Its `receive_bytes()` call waits for each binary JPEG frame. The backend increments a lifetime counter and replaces `latest_frame` in memory with the newest bytes. It logs each received frame. The `/status` endpoint returns whether any WebSocket is connected, the total frames received, and whether a latest frame exists. `/latest.jpg` returns the newest image, or HTTP 404 before the first frame arrives.

Stop increments a session number so any pending asynchronous camera or Canvas work becomes stale. It clears the timer, closes the WebSocket, stops every MediaStream track, clears the video element, and updates the UI. Starting again creates a new session, camera stream, and WebSocket. The backend's total frame count is not reset by disconnecting.

## Manual verification

1. Start the backend and frontend in separate terminals using the commands above.
2. Open `http://localhost:5173`, click **Start camera**, and allow camera access.
3. Check that the preview appears and the connection changes to **Connected**. The sent-frame counter should increase.
4. Check backend state at `http://localhost:8000/status`. `stream_active` should be true and `total_frames_received` should increase.
5. Open `http://localhost:8000/latest.jpg` to view the newest received frame.
6. Click **Stop camera**. The preview should clear, the frontend should show **Disconnected**, and `/status` should report `stream_active: false`. The total frame count should stop increasing.
7. Click **Start camera** again. A fresh WebSocket should connect and the total frame count should resume increasing.

The frame counter in the browser counts successful `WebSocket.send` calls. `/status` is the independent check that the backend received frames. Frames and status counters are held in memory and reset when the backend process restarts.
