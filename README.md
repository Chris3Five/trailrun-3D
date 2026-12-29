# TrailRun 3D: setup guide

TrailRun is a 3D virtual running app for your SHUA A5 (or any treadmill with Bluetooth FTMS).
You see the road from your own eyes. The world is built with Three.js, using photo-textured ground and road,
real HDR skies (Golden Gate Highlands, South Africa) and 3D trees. Your treadmill's incline follows the hills.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | The app: dashboard, routes, Bluetooth and treadmill control |
| `world3d.js` | The 3D world (terrain, road, trees, sky, lighting) |
| `vendor/three/` | Three.js r187, the 3D graphics library |
| `assets/tex/` | Photo textures: grass and forest floor, asphalt, sand, rock cliff, bark |
| `assets/sky/` | The two HDR skies (clear day and hazy golden hour) |
| `assets/models/` | 3D trees, bushes, rocks, grass and flowers |
| `manifest.webmanifest`, `sw.js`, `icons/` | Make it installable and let it work offline |

The whole folder is about 36 MB.

## Step 1: Put it online (free, about 10 minutes)

Web Bluetooth, installing and the 3D world only work from a website, not from a file opened on your computer.
GitHub Pages hosts it for free:

1. Create a free account at **github.com**.
2. Click **+** (top right), then **New repository**. Name it `trailrun`, choose **Public**, and click **Create repository**.
3. On the new repository page, click **uploading an existing file**. Drag in **everything inside this folder**,
   including the `assets`, `vendor` and `icons` folders, and click **Commit changes**. Use Chrome or Edge so the folders keep their structure.
4. Go to **Settings**, then **Pages**. Under *Build and deployment*, set **Source: Deploy from a branch** and **Branch: main / (root)**, then click **Save**.
5. Wait a minute or two. Your app is then live at `https://YOUR-USERNAME.github.io/trailrun/`.

**Already set up the earlier version?** Upload this folder's contents over the old files in the same repository.

## Step 2: Install it on your laptop

1. Open your app's address in **Chrome or Edge**.
2. Click **⬇ Install app** in TrailRun's top bar (or use the install icon in the address bar).
3. TrailRun now has its own icon and window. Press **F** or **⛶** for full screen.

The first visit downloads the 3D world (about 36 MB) and saves it. After that, TrailRun starts even without internet.

## Step 3: Run

1. Close Kinomap, FitShow and the SHUA app. The treadmill accepts only one Bluetooth connection at a time.
2. In TrailRun, click **Connect treadmill** and choose your SHUA.
3. Pick a route and press **Start run**. Control your speed on the console. TrailRun adjusts the incline.

**On your TV:** connect the laptop to the TV with an HDMI cable and press **F** for full screen.

## Ride mode (smart trainer)

Open ⚙ **Route & settings** and choose **🚴 Ride · smart trainer** at the top. You see the road over your handlebars.

1. Close Zwift and any other cycling app, because the trainer accepts one connection at a time.
2. Click **Connect trainer** and choose your trainer from the list.
3. Enter **Your weight**. TrailRun works out your speed from your power, your weight and the gradient, like riding outdoors.
4. Choose a **Trainer mode**:
   - **Hills:** the resistance follows the road. **Hill difficulty** works like Zwift's trainer difficulty (50% halves every climb).
   - **ERG:** the trainer holds a fixed power for structured efforts. Change it during a ride with **+ / −**.

The longer **Highlands Loop** (24 km) and **Mountain Pass** (18 km) routes are made for the bike.
Trainers that only report power (with no FTMS support) still connect, but the hills can't change the resistance.

## Ending a session

**⏏ End session** saves your run or ride and makes the machine safe. A treadmill goes to 0% incline and the belt stops; a trainer goes back to flat. It then disconnects everything, so you can close TrailRun.

## Settings worth knowing (⚙ Route & settings)

- **Graphics:** *High* adds ambient occlusion (soft shadows where objects meet the ground), sharper shadows and denser grass.
  *Balanced* suits most laptops. Use *Low* if the picture stutters. *Classic 2D view* works on any machine.
- **Sky:** *Clear day* or *Hazy golden hour* (a low sun shining through the trees).

## If something isn't right

- **Stuck on "Building the 3D world…":** check the browser's address starts with `https://`, and that every folder was uploaded.
- **Treadmill not in the list:** use **Connection help** and then **Scan all Bluetooth devices**.
- **Incline doesn't move:** open **Log** to see what the treadmill replied.

## Credits

- Three.js, MIT licence (`vendor/three/LICENSE`).
- Textures and skies from Poly Haven (polyhaven.com), CC0.
- Ultimate Nature Pack by Quaternius (quaternius.com), CC0.

## Chase your race-day self
Import a recorded race or ride (GPX from Strava or Garmin Connect) under **Route & settings → Import GPX**.
If the file has timestamps, TrailRun keeps your race-day timing on this device and puts a gold **Race day** marker on the road.
It rides exactly as you did on the day, with the live gap ahead or behind shown on screen.
At the end of the ride you get a split-by-split table comparing today against race day.

Imported courses are laid out from their real map positions. Where a course comes back along the same road, the return leg appears as the other carriageway beside you. Traffic keeps left.
You can choose the scenery for imported routes in settings, and turn the race-day marker off there too.

## Saving rides and runs
At the end of a ride or run, press **Save ride** to keep it on this device. Press **Strava / Garmin file** to download a `.tcx` file with your power, cadence, heart rate, speed and distance.
Upload that file at strava.com (+ → Upload activity) or in Garmin Connect (Import data).
Your saved sessions are listed under **Route & settings → My saved rides and runs**, where you can download or delete them. You can also tick the option there to save every session automatically.

## Structured workouts
Under **Route & settings → Workout**, set your FTP and pick a session. Your trainer holds each interval's watts in ERG while you ride the route you chose, and the route loops if the workout is longer.
The panel on the left shows the current interval, its target watts, the time left, what comes next, and a chart of the whole workout. Power + / − makes the whole workout 5% harder or easier.
**Ramp test:** the target rises 20 W every minute until you can't hold it. The test then ends by itself and offers to set your FTP to 75% of your best minute.
At the end you see how close you were to each interval's target. Your suggested week (Tuesday, Thursday, Saturday, about 4 hours) is at the top of the list.

## Coach (cycling)
Press **🧭 Coach** in the top bar (in Ride mode). Choose a race (date, type, the course GPX for the prediction) or a 16-week fitness and FTP plan, then set your hours a week, the days you can ride and your long-ride day.
- **Plan:** Base, Build, Peak and Taper phases with a lighter week every fourth week, and ramp tests to keep your FTP current. Tap a bar in the chart to jump to that week.
- **Week and sessions:** tap a day to see the session, why it's in your plan, its power chart and steps. **Ride this now** runs it in ERG on any route. You can move or skip it there too.
- **Chat:** type things like "I'm at a wedding on Saturday, move my over-unders to Sunday", "swap Tuesday and Thursday", "skip today", "I'm tired", "I'm sick", "I only have 3 hours this week", "my FTP is 240", "what's on tomorrow?" or "predict my race". It runs on this device from fixed rules, so it only understands phrases like these. Type **help** for the list.
- **Adapting:** after a planned ride you're asked how it felt, and later hard sessions get a little harder or easier. Two easy or two failed key sessions in a row change your FTP. A ramp test ridden to failure sets your FTP. Missed key sessions move to a free day when there's room, and a low week makes the next one lighter. Everything it changes is listed under "What I've changed".
- **Race prediction:** your bike split from your FTP, today and on race day, over every hill of the imported course.
Your plan is stored in this browser, like your saved rides.
