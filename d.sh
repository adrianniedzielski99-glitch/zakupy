set -e
rm -rf ~/z && mkdir -p ~/z/functions && cd ~/z
B=https://raw.githubusercontent.com/adrianniedzielski99-glitch/zakupy/main
curl -sf "$B/fn-index.js?$RANDOM" -o functions/index.js
curl -sf "$B/fn-package.json?$RANDOM" -o functions/package.json
echo '{"functions":{"source":"functions"}}' > firebase.json
echo '{"projects":{"default":"zakupy-f1417"}}' > .firebaserc
echo ">>> instaluje zaleznosci..."
(cd functions && npm install --silent --no-audit --no-fund)
echo ">>> wdrazam funkcje..."
npx -y firebase-tools@latest deploy --only functions --project zakupy-f1417 --non-interactive --force 2>&1 | tee ~/deploy.log | tail -30
echo ">>> KONIEC"
