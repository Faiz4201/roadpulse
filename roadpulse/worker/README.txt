ROADPULSE LIVE WORKER (Windows)
This is a background connection, not a second website. It never reads the 10 demo reports.
1. Start Ollama. Your existing gemma3:4b model works. Node.js 18+ must be installed.
2. Open https://roadpulse-orpin.vercel.app/admin and sign in as admin. Generate a worker key.
3. Extract this folder. Double-click Start-Worker.cmd and paste the worker key when asked.
4. Keep the terminal open (you can minimize it). When the laptop sleeps or disconnects, citizen reports remain pending on the real website. The worker resumes on reconnect. Restart the worker after Windows restarts.
The key is stored locally encrypted by Windows for your account; it can only claim/finish jobs, not sign in as admin or access the entire database. To disconnect, use Revoke worker in the admin page. For a new key, run Reset-Pairing.cmd and pair again.
Gemma sees only the submitted photo and hazard category. It is not proof of a hazard's depth, date, location or authenticity. Uncertain or incompatible photos require a retake. No paid AI APIs are used. No government email is sent automatically.
