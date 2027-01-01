# HEIC test fixture

`orientation-6.heic` comes from [ShayneLin/heic-test-files](https://github.com/ShayneLin/heic-test-files/blob/main/orientation/orientation-6.heic) and is dedicated to the public domain under CC0 1.0; see `LICENSE` in this directory.

The fixture is a 480×320 chart whose HEIF transform rotates it to a 320×480 portrait on display. Its expected top-to-bottom, left-to-right corner colors are B, R, Y, G. The test asserts that the final processed image is upright, so a missing or duplicated HEIC rotation fails the suite.
