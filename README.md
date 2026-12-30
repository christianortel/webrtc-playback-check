# WebRTC playback check

This test opens a private invitation in Chrome and checks whether a viewer on another network can watch a direct WebRTC stream through the end of a synthetic movie. It supports a 3-minute motion check and a 90-minute screening. The guest needs no local movie, camera or microphone.

The test enters a guest name, checks that the file picker is hidden and waits for the host to press Play. It checks for an active peer connection, decoded frames and audible content before sending a reaction. It blocks HTTP movie downloads and never records the stream.

## Run a check

1. Host a synthetic clip with continuous motion and audio in a player you control. The test expects the join form, room state and playback controls referenced in `test.cjs`. Adapt those selectors to your player before testing.
2. Save a short-lived HTTPS invitation with a fragment as the Actions secret `TEST_INVITE`. Keep it out of commits, workflow inputs and logs.
3. As repository owner, manually run **Direct playback integration** on `main`. Select the duration of the clip in seconds. Start the movie within 60 seconds of the guest becoming ready. Let it play at normal speed.
4. Once the test finishes, retire the invitation and remove the secret.

For a local guest, install Node.js 22 or later and Chrome. Run `npm ci --ignore-scripts`, set `TEST_INVITE` in the process environment and run `npm test`. Set `EXPECT_DURATION` to change the local default of 5,400 seconds.

## Interpret the results

The guest samples playback about every five seconds. A passing test reaches the natural end on one direct connection with advancing video and audio. The summary also reports individual frame drops, freezes and the longest time between frame callbacks. Brief glitches can occur between samples. Results apply to the tested browser, clip and network route.

## Group playback integration

Use **Group playback integration** with a 15-minute synthetic clip to test two initial viewers and five later arrivals. The seven Chrome jobs open the same invitation. The third viewer waits 85 seconds before joining and each subsequent viewer waits another 65 seconds. Start playback when the first two are ready. Keep it running continuously and pause when all seven have watched together for several minutes. The host must allow late viewers to enter.

Each job checks for new video and audio about every two seconds, collecting frame drops, receiver freezes, gaps between video callbacks, observed resolution and transport health. Window sizes can vary. A guest count of zero marks a transition between group sizes. A passing job requires all seven viewers to be present at least once and continuous audio and video progress at the sampling interval. Inspect the shorter freeze and frame metrics separately before judging smoothness. Retire the room and delete the secret after the run.

## Full group screening

The **Full group playback integration** workflow tests sustained playback of a 90-minute synthetic source. Dispatch a job per viewer number using the same temporary invitation. Each viewer waits up to 13 minutes for the host. Replace failed connections before playback. When all seven are ready, lock the room, clear the secret and start the video at the beginning. Allow it to finish naturally.

The browser logs five-minute intervals and an end summary. The test checks for all seven seats, elapsed time and continued video, audio and connection activity. Review the separate browser freeze, waiting, frame gap and quality statistics for shorter disruptions even when a job passes. No recordings, caches or artifacts are uploaded.
