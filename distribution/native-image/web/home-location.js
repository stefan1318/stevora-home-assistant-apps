"use strict";

function addHomeLocationMap(form, latitude, longitude, tr) {
  const panel = document.createElement("section");
  panel.className = "home-location-map";
  const open = document.createElement("button");
  open.type = "button";
  open.textContent = tr("Избери на карта (OpenStreetMap)", "Choose on map (OpenStreetMap)");
  panel.append(open);
  const manual = document.createElement("details");
  manual.className = "home-location-coordinates";
  const summary = document.createElement("summary");
  summary.textContent = tr("Въведи координати", "Enter coordinates");
  manual.open = !Number.isFinite(latitude.valueAsNumber) || !Number.isFinite(longitude.valueAsNumber);
  manual.append(summary, latitude.closest("label"), longitude.closest("label"));
  form.append(panel, manual);

  open.onclick = () => {
    const grid = document.createElement("div");
    grid.className = "home-location-tiles";
    const tools = document.createElement("div");
    const status = document.createElement("output");
    status.setAttribute("aria-live", "polite");
    const credit = document.createElement("a");
    credit.href = "https://www.openstreetmap.org/copyright";
    credit.target = "_blank";
    credit.rel = "noopener noreferrer";
    credit.textContent = "© OpenStreetMap";
    let zoom = 4;
    let x = ((longitude.valueAsNumber || 0) + 180) / 360;
    const degrees = Math.max(-85.0511, Math.min(85.0511, latitude.valueAsNumber || 0));
    let y = (1 - Math.asinh(Math.tan(degrees * Math.PI / 180)) / Math.PI) / 2;

    function render() {
      const count = 2 ** zoom;
      const col = Math.floor(x * count);
      const selectedX = (longitude.valueAsNumber + 180) / 360 * count;
      const selectedY = (1 - Math.asinh(Math.tan(latitude.valueAsNumber * Math.PI / 180)) / Math.PI) / 2 * count;
      const row = Math.max(1, Math.min(count - 2, Math.floor(y * count)));
      grid.replaceChildren();
      for (let tileY = row - 1; tileY <= row + 1; tileY++) {
        for (let tileX = col - 1; tileX <= col + 1; tileX++) {
          const wrappedX = ((tileX % count) + count) % count;
          const tile = document.createElement("button");
          tile.type = "button";
          tile.setAttribute("aria-label", tr("Избери в сектор", "Choose in sector") +
            " " + (tileY - row + 2) + ", " + (tileX - col + 2));
          const selected = Math.floor(selectedX) % count === wrappedX && Math.floor(selectedY) === tileY;
          tile.setAttribute("aria-pressed", String(selected));
          const image = document.createElement("img");
          image.alt = "";
          image.draggable = false;
          image.src = "https://tile.openstreetmap.org/" + zoom + "/" + wrappedX + "/" + tileY + ".png";
          tile.append(image);
          tile.onclick = event => {
            const rect = tile.getBoundingClientRect();
            const offsetX = event.detail ? (event.clientX - rect.left) / rect.width : 0.5;
            const offsetY = event.detail ? (event.clientY - rect.top) / rect.height : 0.5;
            longitude.value = ((wrappedX + offsetX) / count * 360 - 180).toFixed(6);
            latitude.value = (Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + offsetY) / count))) * 180 / Math.PI).toFixed(6);
            grid.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
            tile.setAttribute("aria-pressed", "true");
            x = (wrappedX + offsetX) / count;
            y = (tileY + offsetY) / count;
            status.textContent = latitude.value + ", " + longitude.value;
          };
          grid.append(tile);
        }
      }
    }
    function control(text, label, action) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.onclick = () => { action(); render(); };
      tools.append(button);
    }
    control("←", tr("На запад", "Pan west"), () => { x -= 1 / 2 ** zoom; });
    control("→", tr("На изток", "Pan east"), () => { x += 1 / 2 ** zoom; });
    control("↑", tr("На север", "Pan north"), () => { y = Math.max(0, y - 1 / 2 ** zoom); });
    control("↓", tr("На юг", "Pan south"), () => { y = Math.min(1, y + 1 / 2 ** zoom); });
    control("+", tr("Приближи", "Zoom in"), () => { zoom = Math.min(19, zoom + 1); });
    control("−", tr("Отдалечи", "Zoom out"), () => { zoom = Math.max(2, zoom - 1); });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = tr("Скрий картата", "Hide map");
    close.onclick = () => { panel.replaceChildren(open); open.focus(); };
    panel.replaceChildren(tools, grid, status, credit, close);
    render();
    tools.firstElementChild.focus();
  };
}
