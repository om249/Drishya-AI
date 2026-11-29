# Drishya frontend

This React workspace uses Vite, Lucide icons, and the authenticated Drishya API. Theme tokens and controls are in `src/index.css`. Public and workspace layouts live in `src/workspace.css`, and feature layouts live in `src/modules.css`. The appearance control supports Light, Dark, and System. Authentication, workspace screens and the Word renderer load on demand.

Run `npm.cmd ci` and `npm.cmd run dev` from this directory. Vite serves browser requests at `/api` and forwards them to FastAPI at `http://127.0.0.1:8000`. Set `DRISHYA_API_PROXY_TARGET` in `.env` for a different backend port. For a separately hosted API, set `VITE_API_URL` to its public URL ending in `/api` and allow the frontend origin on the backend. Run `npm.cmd run lint` and `npm.cmd run build` to check frontend changes. See the [project setup guide](../README.md) for PostgreSQL, SMTP and AI configuration.
