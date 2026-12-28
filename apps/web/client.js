const theme = document.querySelector("#theme");
function setTheme(mode) {
  document.documentElement.style.colorScheme = mode;
  theme.textContent =
    mode === "light dark" ? "System" : mode === "light" ? "Light" : "Dark";
}
setTheme(localStorage.theme || "light dark");
theme.onclick = () => {
  localStorage.theme =
    theme.textContent === "System"
      ? "dark"
      : theme.textContent === "Dark"
        ? "light"
        : "light dark";
  setTheme(localStorage.theme);
};
for (const block of document.querySelectorAll("pre code")) {
  const copy = document.createElement("button");
  copy.textContent = "Copy";
  copy.onclick = async () => {
    await navigator.clipboard.writeText(block.textContent);
    copy.textContent = "Copied";
  };
  block.parentElement.after(copy);
}
const steps = [...document.querySelectorAll("[data-step]")];
function show() {
  const step = Number(location.hash.split("step-")[1]) || 0;
  steps.forEach((el, i) => (el.hidden = i !== step));
  const active = steps[step] || steps[0];
  if (active) {
    active.hidden = false;
    active.querySelector("button").focus({ preventScroll: true });
  }
}
if (steps.length) {
  document.querySelectorAll("[data-next]").forEach(
    (el) =>
      (el.onclick = () => {
        location.hash = "step-" + el.dataset.next;
      }),
  );
  window.onhashchange = show;
  if (location.hash.startsWith("#step-")) show();
}
