import { getTheme } from "./theme.js?v=20261218";

const LIGHT = {
  labelBg: "#f6f5f1",
  label: "#242420",
  muted: "#716e66",
  edge: "#b8b4aa",
  border: "#f6f5f1",
  nodeBorder: "#191814",
  accent: "#2e6c91",
  dim: 0.16
};

const DARK = {
  labelBg: "#0d0d0d",
  label: "#f2f1ec",
  muted: "#989891",
  edge: "#62615b",
  border: "#0d0d0d",
  nodeBorder: "#ffffff",
  accent: "#8eb8d8",
  dim: 0.14
};

export function graphStyle() {
  const theme = getTheme() === "dark" ? DARK : LIGHT;
  return [
    {
      selector: "node",
      style: {
        width: 42,
        height: 42,
        shape: "ellipse",
        "background-color": "data(color)",
        "background-image": "data(icon)",
        "background-width": "64%",
        "background-height": "64%",
        "background-fit": "contain",
        "background-repeat": "no-repeat",
        "background-position-x": "50%",
        "background-position-y": "50%",
        "background-image-smoothing": "yes",
        "border-width": 1.5,
        "border-color": theme.nodeBorder,
        label: "data(label)",
        color: theme.label,
        "font-family": "Inter, 'IBM Plex Sans Arabic', sans-serif",
        "font-size": 10.5,
        "font-weight": 500,
        "text-wrap": "ellipsis",
        "text-max-width": "150px",
        "text-overflow-wrap": "anywhere",
        "text-halign": "center",
        "text-valign": "bottom",
        "text-margin-y": 7,
        "text-background-color": theme.labelBg,
        "text-background-opacity": 0.88,
        "text-background-padding": "2px",
        "text-background-shape": "roundrectangle",
        "text-events": "yes",
        "overlay-opacity": 0,
        "min-zoomed-font-size": 6
      }
    },
    {
      selector: "edge",
      style: {
        "curve-style": "bezier",
        "control-point-step-size": 38,
        width: 1.3,
        "line-color": theme.edge,
        "target-arrow-color": theme.edge,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.68,
        label: "data(label)",
        color: theme.muted,
        "font-family": "Inter, 'IBM Plex Sans Arabic', sans-serif",
        "font-size": 8.5,
        "font-weight": 500,
        "text-rotation": "none",
        "text-background-color": theme.labelBg,
        "text-background-opacity": 0.9,
        "text-background-padding": "2px",
        "text-background-shape": "roundrectangle",
        "text-max-width": "120px",
        "text-wrap": "ellipsis",
        "overlay-opacity": 0,
        "min-zoomed-font-size": 5
      }
    },
    {
      selector: "node.label-editing",
      style: {
        "text-opacity": 0
      }
    },
    {
      selector: "node:selected",
      style: {
        "border-width": 3,
        "border-color": theme.accent,
        "underlay-color": theme.accent,
        "underlay-opacity": 0.18,
        "underlay-padding": 7
      }
    },
    {
      selector: "node.search-hit",
      style: {
        "border-width": 3,
        "border-color": theme.accent,
        "underlay-color": theme.accent,
        "underlay-opacity": 0.2,
        "underlay-padding": 6
      }
    },
    {
      selector: "node.connect-source",
      style: {
        "border-width": 3,
        "border-color": theme.accent,
        "underlay-color": theme.accent,
        "underlay-opacity": 0.25,
        "underlay-padding": 8
      }
    },
    {
      selector: "node.dimmed",
      style: {
        opacity: theme.dim,
        "text-opacity": theme.dim,
        "underlay-opacity": 0
      }
    },
    {
      selector: "edge.dimmed",
      style: {
        opacity: 0.08,
        "text-opacity": 0
      }
    },
    {
      selector: "edge:selected",
      style: {
        width: 2.2,
        "line-color": theme.accent,
        "target-arrow-color": theme.accent,
        color: theme.accent,
        "text-background-opacity": 1
      }
    }
  ];
}
