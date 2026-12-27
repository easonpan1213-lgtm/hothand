# hothand

Basketball shot tracker that runs in the browser. Point your phone at the hoop and it counts makes and misses, draws the ball path, and builds a shot map and heat zones. It also counts the dribbles in each move, from the moment you start it until you shoot, and labels each shot: spot-up, on the move, pull-up, layup or floater.

- For shots that miss, it works out whether the ball was short, long, left or right (`miss.js`), and shows the habit across a workout. When the video doesn't settle it, the shot is marked not sure.
- No account. Stats and videos stay in your browser. Use **Me > Export backup** to move stats to another device.
- Live camera needs HTTPS and works best in Safari or Chrome on a phone. You can also import a video.
- **Two phones (optional).** After the first phone finds the hoop, tap *Add a second phone*, scan its code with the second phone, then show the second phone's code to the first. They connect directly over the same Wi-Fi or hotspot. Only numbers are sent, never video, and no server is involved. The second phone double-checks makes and measures form from the side.
- Frames are analysed in background workers (`engine.js`), so the picture plays like a normal recording. Browsers without worker canvas support run the same code in the page.
- Imported videos are decoded frame by frame (`reel.js`), so no frame is skipped on a slow device and the same video gives the same result every time. If the browser can't decode the file this way, it is analysed while it plays.
- Shot spots need the painted court lines. If someone is standing on them when you start, the app keeps looking and switches spots on once it can line up the court.
- Every camera session keeps its video on the device, even when no hoop or shot was found. Open the workout to save, send or re-analyse it.
- Save the full video, every shot, only makes or only misses, with or without the ball path line (`film.js`). Optional extras: slow motion on makes, a fire or lightning effect on the hoop (`fx.js`), a 9:16 size for stories, and every make stacked in one picture (`stack.js`). Clips are cut on the device with WebCodecs (iOS 16.4 or later).
- **Delete empty parts** cuts out the time when nobody is shooting to free space (`trim.js`). It checks for movement near the hoop first, so shots that weren't counted are kept, and it never re-encodes the picture. Stats and their original times don't change; `Clips.cut` holds the parts kept and `Film.local` converts times to match the shorter video.
- **Export report** on a workout turns it into one tall picture (`report.js`), ready to save to Photos or send. It is drawn on the device.
- **Check my form** (`form.js`) looks only at the shooting motion, with no hoop in frame. Film from the side: it finds each shot from the body, measures knee bend, elbow, lean, release time and follow-through, and replays it in slow motion with a skeleton, alone or next to another shot. In two-phone mode the second phone saves the same thing, with makes and misses marked by the first.
- **Finale.** When a workout ends, a 3D model takes one shot while the camera runs from head to toe, and the numbers from that workout appear on the body and the ball path (`finale.js`). The knee, elbow, jump, ball peak and entry angle follow what was measured. Anything that wasn't measured is left out. It can be saved as a vertical video.
- **3D replay** (`replay.js`). Every located shot of a workout is flown again on a 3D court: one shot in bullet time, then the whole workout, then every path lit up together. Drag to turn the camera, pause, look out from the hoop or down from above, or step through single shots. Spot, peak and entry angle are the measured ones; the release height comes from the model, and the bounce after a miss is simulated from the measured direction. Shots without a location aren't drawn. It can be saved as a vertical video.
- **Shooting games** (`coach.js`): five-spot challenge, three-point contest, around the world, beat the clock, three lives and beat the pro. The camera counts, a voice tells you where to go next, and your best result is kept.
- **Coached workouts** (`coach.js`): shooting plans in three levels, each with a suggested time, effort and rest. The voice (the phone's own speech, so it comes out of your earphones) says where to stand, what to shoot, how many are left and when to rest. When you move on, it reads out your makes and percentage from the spot you just left. Several plans follow [Penfield Basketball's published workouts](https://media.hometeamsonline.com/photos/basketball/PENFIELDBASKETBALL/9._100_Made_Shots_Shooting_Workout.pdf). When the camera can't tell where you stood, the shot map uses the spot the coach sent you to and marks it as estimated.
- **Several shooters, one hoop** (`who.js`). Tap *Group* before you start and take turns: each shot is matched to its shooter by shirt and shorts colour (MoveNet finds the body, no face recognition), and everyone gets their own percentage, shot map, heat zones and form. Name each person from a photo afterwards. A shot that can't be matched is marked not sure, and any shot can be moved to someone else. People in the same outfit can't be told apart. If you forget to turn it on, the workout page offers to split it. Photos stay on the device.
- **Player card** (`card.js`) turns your workouts into six ratings and an overall: three, mid-range, paint, consistency, stamina and volume. It is recalculated after every workout, so it goes up and down, and it can be sent as a picture. A rating stays locked until there is enough data for it. The photo on the card is optional and stays on the device.
- Plain static files, no build step. Serve this folder from any HTTPS host.

投籃紀錄網站：用手機對著籃框，自動判斷命中和沒進，產生軌跡、投籃點和熱區。不用帳號，數據和影片只存在你的瀏覽器裡。

Uses [TensorFlow.js](https://github.com/tensorflow/tfjs) and the MoveNet Lightning model, both by Google under the Apache License 2.0.

`qr.js` bundles [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) and [jsQR](https://github.com/cozmo/jsQR) (Apache License 2.0).

`mediabunny.js` bundles [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8, unmodified (Mozilla Public License 2.0).

`three.min.js` bundles the parts of [three.js](https://github.com/mrdoob/three.js) r188 that the finale and the 3D replay use (MIT). `player.bin` is the 3D model, made from the [MakeHuman](http://www.makehumancommunity.org) base body and shoes, released as CC0. Its kit, head and colours were made for this site.
