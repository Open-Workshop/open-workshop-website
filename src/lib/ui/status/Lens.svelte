<svg viewBox="0 0 124 124" aria-hidden="true">
  <g>
    <circle cx="53" cy="53" r="45" />
    <path d="M85 85 116 116" />
  </g>
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    fill: none;
    stroke: #91bffd;
    stroke-width: 16;
    stroke-linecap: round;
  }
  g {
    transform-origin: center;
  }
  @media (prefers-reduced-motion: no-preference) {
    g {
      animation: search 1.06s var(--status-scene-delay) ease-in-out backwards;
    }
  }
  @keyframes search {
    0% {
      transform: translate(-8px, 9px) rotate(-7deg);
    }
    36% {
      transform: translate(8px, -5px) rotate(3deg);
    }
    68% {
      transform: translate(-2px, 1.5px) rotate(-1deg);
    }
    100% {
      transform: none;
    }
  }
</style>
