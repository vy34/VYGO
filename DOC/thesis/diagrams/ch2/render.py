"""Render the two theoretical figures for Chapter 2 with Matplotlib."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle


OUTPUT = Path(__file__).resolve().parent
WIDTH = 15 / 2.54
INK = "#192129"
ACCENT = "#284f67"

plt.rcParams.update({
    "font.family": "serif",
    "font.serif": ["Times New Roman", "DejaVu Serif"],
    "font.size": 11,
    "axes.labelcolor": INK,
    "text.color": INK,
    "xtick.color": INK,
    "ytick.color": INK,
    "mathtext.fontset": "stix",
})

# Equation (2.2) with the same level and trend for both forecasts.
horizons = list(range(13))
level, trend, damping = 100, 8, 0.8
linear = [level + horizon * trend for horizon in horizons]
damped = [level + trend * sum(damping ** k for k in range(1, h + 1)) for h in horizons]

fig, ax = plt.subplots(figsize=(WIDTH, 3.0))
fig.subplots_adjust(left=0.16, right=0.96, bottom=0.20, top=0.93)
ax.plot(horizons, linear, color=INK, linewidth=1.6, linestyle="--", label="Linear trend")
ax.plot(horizons, damped, color=ACCENT, linewidth=1.8, label="Damped trend")
ax.scatter(0, level, color=INK, s=18, zorder=3, clip_on=False)
ax.set(xlim=(0, 12), ylim=(95, 202), xlabel="Forecast horizon (periods)", ylabel="Forecast (units)")
ax.set_xticks(range(0, 13, 2))
ax.set_yticks([100, 125, 150, 175, 200])
ax.spines[["top", "right"]].set_visible(False)
ax.grid(axis="y", color="#d7d7d7", linewidth=0.6)
ax.set_axisbelow(True)
ax.legend(loc="upper left", frameon=False, handlelength=2.4)
fig.savefig(OUTPUT / "fig-2-01-holt-trend.png", dpi=350)
plt.close(fig)

# Show where each version is stored after the second update.
fig, ax = plt.subplots(figsize=(WIDTH, 2.05))
fig.subplots_adjust(left=0.037, right=0.966, bottom=0.06, top=0.93)
ax.set(xlim=(-0.1, 9.8), ylim=(0.2, 2.85))
ax.axis("off")
segments = (
    (0, 3.1, "Version 1", "History table", "#f0f1f2"),
    (3.1, 6.2, "Version 2", "History table", "#f0f1f2"),
    (6.2, 9.5, "Version 3", "Current table", "#dde9f0"),
)
for start, end, version, storage, fill in segments:
    ax.add_patch(Rectangle((start, 1.51), end - start, 1.08,
                           facecolor=fill, edgecolor=INK, linewidth=0.9))
    centre = (start + end) / 2
    ax.text(centre, 2.23, version, ha="center", va="center", fontweight="bold")
    ax.text(centre, 1.82, storage, ha="center", va="center")

ax.annotate("", xy=(9.72, 1.24), xytext=(0, 1.24),
            arrowprops={"arrowstyle": "->", "linewidth": 0.95, "color": INK})
ax.vlines([0, 3.1, 6.2], 1.15, 1.51, color=INK, linewidth=0.9)
for x, label, event in ((0, "t_0", "Insert"), (3.1, "t_1", "First update"), (6.2, "t_2", "Second update")):
    ax.text(x + 0.12, 0.92, f"${label}$", ha="left", va="center")
    ax.text(x + 0.12, 0.55, event, ha="left", va="center")
ax.text(9.53, 0.92, "System time", ha="right", va="center")
fig.savefig(OUTPUT / "fig-2-02-temporal-versions.png", dpi=350)
plt.close(fig)
