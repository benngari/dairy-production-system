Dairy Pro update

1. Extract this zip INTO your project folder (the one that contains "server" and "client").
   You should then see: apply-update.ps1, update-manifest.txt and an "update" folder next to them.
2. Open PowerShell in that folder and run:
       powershell -ExecutionPolicy Bypass -File .\apply-update.ps1
3. Answer Y when asked. It pushes the server first, then waits for you to confirm Render is Live.
