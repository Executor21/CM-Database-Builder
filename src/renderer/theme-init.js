// before the first drawing, so that the window does not open light and turn dark
document.documentElement.dataset.theme = localStorage.getItem("theme") === "dark" ? "dark" : "light";
