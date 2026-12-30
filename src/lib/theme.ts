export const THEME_KEY = "tam_theme";
export const themeColors = { dark: "#101116", light: "#f8f8f6" };

/** Runs before the first paint: the saved choice, or else what the device prefers. */
export const themeScript = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t})()`;

/* The store adds a third choice, "system", and follows the device while it is chosen. */
export type ThemePref = "light" | "dark" | "system";
export const storeThemeColors = { dark: "#090a0c", light: "#ffffff" };

/**
 * Runs before the first paint on store pages. `data-theme` is the colour in use and `data-theme-pref` the choice
 * behind it. It also keeps the colour right when the device changes, or another tab makes a new choice.
 */
export const storeThemeScript = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: light)");
function p(){var v;try{v=localStorage.getItem("${THEME_KEY}")}catch(e){v=d.dataset.themePref}return v==="light"||v==="dark"?v:"system"}
function a(){var v=p(),t=v==="system"?(m.matches?"light":"dark"):v;d.dataset.theme=t;d.dataset.themePref=v;
document.querySelectorAll('meta[name="theme-color"]').forEach(function(x){x.setAttribute("content",t==="light"?"${storeThemeColors.light}":"${storeThemeColors.dark}")})}
a();m.addEventListener("change",a);addEventListener("storage",function(e){if(e.key==="${THEME_KEY}")a()});addEventListener("DOMContentLoaded",a)})()`;
