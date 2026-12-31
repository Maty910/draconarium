"use strict";

const POLICY = Object.freeze({
    posterPath: "assets/poster.png",
    videoPath: "assets/guardia.mp4",
    posterOnReducedMotion: true,
    posterOnVideoFailed: true,
});
const VIDEO_OPTIONS = Object.freeze({
    playing: true,
    muted: true,
    loop: true,
    controls: false,
});

function selectPresentation({ reducedMotion = false, videoFailed = false } = {}) {
    const poster = (POLICY.posterOnReducedMotion && reducedMotion)
        || (POLICY.posterOnVideoFailed && videoFailed);
    if (poster) {
        return Object.freeze({ kind: "poster", src: POLICY.posterPath });
    }
    return Object.freeze({
        kind: "video",
        src: POLICY.videoPath,
        poster: POLICY.posterPath,
        ...VIDEO_OPTIONS,
    });
}

module.exports = Object.freeze({
    POSTER_PATH: POLICY.posterPath,
    VIDEO_PATH: POLICY.videoPath,
    VIDEO_OPTIONS,
    selectPresentation,
});