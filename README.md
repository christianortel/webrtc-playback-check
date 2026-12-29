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
