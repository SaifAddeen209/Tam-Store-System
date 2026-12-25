export const THEME_KEY = "tam_theme";
export const themeColors = { dark: "#101116", light: "#f8f8f6" };

/** Runs before the first paint: the saved choice, or else what the device prefers. */
export const themeScript = `(function(){var t;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t})()`;
