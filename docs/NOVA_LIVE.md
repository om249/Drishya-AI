# Nova Live

Open **Mock Interviews** and choose **Nova Voice** or **Nova Video**. The setup screen checks the microphone, camera, browser voice and interview API. Choose a personality, voice, speech language, speaking rate, volume and caption preferences. Video supports Nova Focus, Side by Side and Candidate Focus. Preferences survive a reload in the same interview tab. Microphone, camera and recording consent require fresh user action. The Focus control hides the surrounding workspace during practice.

## Speaking and answering

- **Read question** starts browser speech synthesis. Use **Interrupt** to stop it. **Read then listen** starts dictation after the read-aloud finishes. The stage shows the current question while Nova is speaking when captions are enabled.
- Browser dictation requires independent consent. Browser speech services can process microphone audio, depending on the browser and operating system. Drishya submits only the final answer text for evaluation. Interim recognition appears in live captions and finalized text remains editable before submission in manual mode.
- Manual submission is the default. In automatic mode, a configurable pause after finalized dictation can submit the answer. The flow waits for a finalized transcript and checks device activity when it is available. Auto-advance can read the next question and start listening again with consent.
- **Clarify question** requests a short rephrasing through the existing Nova provider stack. Clarification is saved per question and reused on repeat requests. The candidate can still read, type or repeat the original question when speech features are unavailable.
- Outside text fields, use Alt+M for the microphone, Alt+C for the camera, Alt+R to repeat, Alt+L for captions, Alt+P to pause or resume, and Alt+F for full screen.

## Recording and replay

Enable the microphone and, for Nova Video, turn on the camera. Open **Local recording**, grant recording consent and choose **Start recording**. Pause, resume or stop and save a clip. Saving uses browser storage on the current device. Stop and save before closing the browser to keep the fullest recording. Periodic chunks can make part of an interrupted recording recoverable, depending on the browser and recording format.

Voice clips contain the candidate microphone. Video clips contain the candidate camera and microphone. Browser speech synthesis is outside the recording stream. Speaker playback can still be audible if it reaches the candidate microphone. Recordings use WebM with Opus where available, with native MP4/M4A or Ogg fallbacks where supported. Economy, Standard and High Quality request different capture resolutions and encoding bitrates. The camera may select an available resolution near the requested one.

Open **Interview Replay** in Mock Interviews or from interview results to play, seek, rename, download or delete local clips. Jump to saved question, clarification and answer submission markers. The searchable transcript uses persisted Nova questions, clarifications and submitted answers. It can be copied or downloaded as TXT. Word counts, estimated pace, recognized fillers and speech pauses are derived from browser recognition events when timing is available. They are practice estimates and are separate from technical scores.

## Architecture and privacy

- The Canvas 2D core draws the active interview state at up to roughly 30 frames per second. It respects reduced-motion preferences and skips drawing in hidden tabs. Web Audio measures microphone RMS for the listening indicator. Browser speech events drive the speaking animation.
- Browser recognition and synthesis only run after user interaction. The app stops recognition before Nova speaks and cancels speech before starting dictation. Existing REST interview operations, recoverable session identifiers, request guards, and Gemini, Groq and OpenRouter fallbacks continue to handle state and scoring.
- MediaRecorder writes chunks to IndexedDB on the app origin. Local clips and communication samples are scoped to the signed-in account in the app. They remain on the device until deleted or browser storage is cleared. Browser storage is accessible to the browser profile and other authorized code on the same origin. Drishya sends camera and microphone recordings to no server.
- PostgreSQL revision `20261201_19` adds interview personality and nullable per-question clarification. The professional default preserves the behavior of older sessions. Owner-only interview state includes previously stored answer text. The clarification route verifies interview ownership, the question relationship and current interview state. [API reference](API.md)
- There are no new runtime dependencies or required environment variables. Microphone and camera access requires localhost or HTTPS. Speech and recording support are runtime-detected. Browser-native dictation, speech synthesis and capture formats are based on browser and OS capabilities. [Web Speech API](https://webaudio.github.io/web-speech-api/) · [Web Audio API](https://webaudio.github.io/web-audio-api/) · [MediaStream Recording](https://w3c.github.io/mediacapture-record/)

## Development and verification

Apply `python -m alembic upgrade head` from the project's backend environment. Run the backend tests with `python -m pytest -q -p no:cacheprovider`. Run frontend lint and the production build. For manual browser QA, allow and deny device permissions, test natural pacing and interruption with a microphone, verify audio and video replay and chapter seeking, and try a text answer with speech disabled.

Current gaps are listed in [the production guide](PRODUCTION.md#current-product).
