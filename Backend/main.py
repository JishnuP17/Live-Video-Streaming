import logging

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("live_video_streaming")

app = FastAPI(title="Live Video Streaming API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://streaming-hg2tkf1r6-jishnup17.vercel.app"],
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
)

total_frames_received = 0
latest_frame = None
active_connections = set()


@app.websocket("/video")
async def receive_video(websocket: WebSocket):
    global total_frames_received, latest_frame

    await websocket.accept()
    active_connections.add(websocket)
    logger.info("Video client connected; active connections: %s", len(active_connections))

    try:
        while True:
            frame = await websocket.receive_bytes()
            if not frame:
                logger.warning("Received an empty frame; ignoring it")
                continue

            total_frames_received += 1
            latest_frame = frame
            logger.info("Received frame %s (%s bytes)", total_frames_received, len(frame))
    except WebSocketDisconnect:
        logger.info("Video client disconnected")
    except Exception:
        logger.exception("Error while receiving a video frame")
        try:
            await websocket.close(code=1011, reason="Frame receive error")
        except RuntimeError:
            pass
    finally:
        active_connections.discard(websocket)
        logger.info("Streaming active: %s", bool(active_connections))


@app.get("/status")
async def get_status():
    return {
        "stream_active": bool(active_connections),
        "total_frames_received": total_frames_received,
        "latest_frame_available": latest_frame is not None,
    }


@app.get("/latest.jpg")
async def get_latest_frame():
    if latest_frame is None:
        return Response(
            content="No video frame has been received yet.",
            status_code=404,
            media_type="text/plain",
        )

    return Response(content=latest_frame, media_type="image/jpeg")
