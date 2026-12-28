# Running FindYourCollege on your Mac

The short version for the copy at `~/CollegeRecommender/FindYourCollege`. The full
guide, including Windows and a fresh machine, is in [`README.md`](README.md).

## Once, and again after a pull

```bash
cd ~/CollegeRecommender/FindYourCollege/mobile
npm install                               # whenever package.json has changed
```

```bash
cd ~/CollegeRecommender/FindYourCollege/server
npm install
npm run seed                              # whenever the dataset has changed
```

`npm run seed` adds and updates colleges in the database that `MONGODB_URI` in
`server/.env` points to; accounts and shortlists are not touched. Check that address first. If the same Atlas cluster also
holds another project, the database name at the end of the address must be this
project's own.

The recommendation service needs its virtual environment once:

```bash
cd ~/CollegeRecommender/FindYourCollege/ml-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Every time

```bash
# Terminal 1 - recommendation engine, in the background
cd ~/CollegeRecommender/FindYourCollege
./start-ml.sh                             # http://localhost:8000

# Terminal 2 - API
cd ~/CollegeRecommender/FindYourCollege/server
npm run dev                               # http://localhost:4000

# Terminal 3 - mobile app
cd ~/CollegeRecommender/FindYourCollege/mobile
npx expo start
```

Check `http://localhost:4000/api/health` first. It reports the API, the database
and the recommendation service, so it is the fastest way to see what is not up.

Then press `a` for an Android emulator or `i` for an iOS simulator (this one needs
Xcode). On a phone with Expo Go, open **Server settings** on the sign-in screen and
enter your Mac's address on the Wi-Fi, for example `http://192.168.1.5:4000/api`;
`ipconfig getifaddr en0` prints it. A phone cannot resolve your Mac's `localhost`.

Port 5000 is used by AirPlay on macOS, so do not move the API there.

`./start-ml.sh stop` stops the recommendation service when you are done.

## Tests

```bash
cd ~/CollegeRecommender/FindYourCollege/ml-service
.venv/bin/python3 -m unittest discover -s tests -t .     # 220 tests
```

```bash
cd ~/CollegeRecommender/FindYourCollege/server
npm test                                                 # 164 tests
```

To check that the app still compiles for both platforms without opening it:

```bash
cd ~/CollegeRecommender/FindYourCollege/mobile
npx expo export --platform android --platform ios --output-dir /tmp/fyc-export
```

That proves every import resolves and every file compiles. It does not replace
opening the app on a phone.
