"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import Link from "./shim.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { Wordmark } from "./logo.js";
import { Viewer } from "./viewer.js";
const HINT_MS = 7000;
const TROUBLE = {
  refused: [
    "The camera is off",
    "Allow it for this site in your browser’s settings, then try again.",
  ],
  nocamera: [
    "No camera opened",
    "Another app may be using it. Close that app and try again.",
  ],
  unsupported: [
    "This browser can’t open the camera",
    "Open this page in Safari or Chrome.",
  ],
  failed: ["It didn’t load", "Check your connection and try again."],
};
export function LivingPageExperience({ page, cover, inside }) {
  const [phase, setPhase] = useState("intro");
  const [hint, setHint] = useState(false);
  const [sound, setSound] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const canvas = useRef(null);
  const camera = useRef(null);
  const film = useRef(null);
  const viewer = useRef(null);
  const wanted = useRef(false);
  const play = useCallback(() => {
    film.current?.play().then(
      () => setNeedsTap(false),
      () => setNeedsTap(true),
    );
  }, []);
  useEffect(() => {
    if (!canvas.current || !camera.current || !film.current) return;
    const el = film.current;
    const stop = (to) => () => {
      wanted.current = false;
      el.pause();
      setPhase(to);
    };
    const v = new Viewer(
      page,
      { canvas: canvas.current, camera: camera.current, film: el },
      {
        seen: () => {
          wanted.current = true;
          setPhase("playing");
          play();
        },
        lost: stop("looking"),
        gone: stop("nocamera"),
        failed: stop("failed"),
      },
    );
    viewer.current = v;
    v.load();
    const away = () => {
      wanted.current = false;
      el.pause();
      if (document.hidden) return;
      v.look();
      setPhase((p) => (p === "playing" ? "looking" : p));
    };
    document.addEventListener("visibilitychange", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      v.destroy();
    };
  }, [page, play]);
  useEffect(() => {
    if (phase !== "looking") return;
    const t = setTimeout(() => setHint(true), HINT_MS);
    return () => {
      clearTimeout(t);
      setHint(false);
    };
  }, [phase]);
  const start = async () => {
    if (
      !window.isSecureContext ||
      !navigator.mediaDevices?.getUserMedia ||
      !window.Worker
    )
      return setPhase("unsupported");
    setPhase("starting");
    const el = film.current;
    el?.play().then(
      () => {
        if (!wanted.current) el.pause();
        el.currentTime = 0;
      },
      () => {},
    );
    try {
      await viewer.current?.open();
      setPhase((p) => (p === "starting" ? "looking" : p));
    } catch (e) {
      viewer.current?.close();
      const name = e?.name ?? "";
      setPhase(
        /NotAllowed|Security/.test(name)
          ? "refused"
          : /NotFound|NotReadable|Overconstrained|Abort/.test(name)
            ? "nocamera"
            : "unsupported",
      );
    }
  };
  const close = () => {
    viewer.current?.close();
    wanted.current = false;
    film.current?.pause();
    setNeedsTap(false);
    setPhase("intro");
  };
  const live = phase === "looking" || phase === "playing";
  const trouble = TROUBLE[phase];
  const says =
    phase === "looking"
      ? hint
        ? "A little closer, and away from any glare"
        : "Point it at the photograph"
      : phase === "playing" && needsTap
        ? "Tap to play"
        : "";
  return _jsxs("main", {
    id: "main",
    className: "living-page",
    "data-living-page": page.slug,
    "data-phase": phase,
    children: [
      _jsxs("div", {
        className: "living-stage",
        "aria-hidden": !live,
        inert: !live,
        children: [
          _jsx("video", {
            ref: film,
            src: page.film.src,
            crossOrigin: "anonymous",
            muted: true,
            loop: true,
            playsInline: true,
            preload: "auto",
            disableRemotePlayback: true,
          }),
          _jsx("video", { ref: camera, muted: true, playsInline: true }),
          _jsx("canvas", { ref: canvas }),
          needsTap &&
            _jsx("button", {
              type: "button",
              "aria-label": "Play the film",
              className: "living-tap",
              onClick: play,
            }),
          _jsxs("div", {
            className: "living-top",
            children: [
              _jsx("button", {
                type: "button",
                onClick: close,
                children: "Close",
              }),
              phase === "playing" &&
                _jsx("button", {
                  type: "button",
                  "aria-pressed": sound,
                  onClick: () => {
                    if (film.current) film.current.muted = sound;
                    setSound(!sound);
                    play();
                  },
                  children: sound ? "Mute" : "Play sound",
                }),
            ],
          }),
          _jsx("p", {
            role: "status",
            className: "living-says",
            "data-on": says ? "" : undefined,
            children: says,
          }),
        ],
      }),
      !live &&
        _jsxs("div", {
          className: "living-paper",
          children: [
            _jsx(Link, {
              href: "/",
              "aria-label": "DZND, home",
              className: "living-mark",
              children: _jsx(Wordmark, {}),
            }),
            _jsx("h1", { children: "Living Pages" }),
            phase === "watch"
              ? _jsx(FilmAlone, { page: page })
              : _jsxs("div", {
                  className: "living-book",
                  role: "img",
                  "aria-label": page.book.alt,
                  children: [
                    _jsx("div", {
                      className: "living-inside",
                      children: inside,
                    }),
                    _jsx("div", { className: "living-cover", children: cover }),
                  ],
                }),
            _jsxs("div", {
              className: "living-words",
              children: [
                trouble
                  ? _jsxs("div", {
                      role: "alert",
                      children: [
                        _jsx("h2", { children: trouble[0] }),
                        _jsx("p", { children: trouble[1] }),
                      ],
                    })
                  : phase !== "watch" &&
                    _jsx("p", {
                      role: "status",
                      children:
                        phase === "starting"
                          ? "Your phone will ask to use the camera."
                          : `Hold your camera over the photograph in ${page.printed}.`,
                    }),
                phase !== "unsupported" &&
                  _jsx("button", {
                    type: "button",
                    className: "living-begin",
                    onClick: start,
                    disabled: phase === "starting",
                    children: trouble ? "Try again" : "Open the camera",
                  }),
                phase !== "watch" &&
                  _jsx("button", {
                    type: "button",
                    className: "living-text",
                    onClick: () => setPhase("watch"),
                    children: "Watch without the camera",
                  }),
                phase === "intro" &&
                  _jsx("small", {
                    children: "Nothing your camera sees leaves your phone.",
                  }),
              ],
            }),
          ],
        }),
    ],
  });
}
function FilmAlone({ page }) {
  const ref = useRef(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const { size, window: win } = page.film.place;
  const turn = page.film.turn ?? 0;
  const sideways = turn === 90 || turn === -90;
  const ratio = sideways ? win.h / win.w : win.w / win.h;
  const width = (size.w / (sideways ? win.h : win.w)) * 100;
  const shiftX = ((size.w / 2 - (win.x + win.w / 2)) / size.w) * 100;
  const shiftY = ((size.h / 2 - (win.y + win.h / 2)) / size.h) * 100;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = false;
    el.play().catch(() => {
      el.muted = true;
      setMuted(true);
      el.play().catch(() => setPaused(true));
    });
  }, []);
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  };
  return _jsxs("div", {
    className: "living-film",
    style: { aspectRatio: String(ratio) },
    children: [
      _jsx("video", {
        ref: ref,
        src: page.film.src,
        loop: true,
        playsInline: true,
        preload: "auto",
        disableRemotePlayback: true,
        onClick: toggle,
        onPlay: () => setPaused(false),
        onPause: () => setPaused(true),
        style: {
          width: `${width}%`,
          aspectRatio: `${size.w} / ${size.h}`,
          transform: `translate(-50%, -50%) rotate(${turn}deg) translate(${shiftX}%, ${shiftY}%)`,
        },
      }),
      _jsxs("div", {
        children: [
          _jsx("button", {
            type: "button",
            onClick: toggle,
            children: paused ? "Play" : "Pause",
          }),
          _jsx("button", {
            type: "button",
            "aria-pressed": !muted,
            onClick: () => {
              if (ref.current) ref.current.muted = !muted;
              setMuted(!muted);
            },
            children: muted ? "Play sound" : "Mute",
          }),
        ],
      }),
    ],
  });
}
