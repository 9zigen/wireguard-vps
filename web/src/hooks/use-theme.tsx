import * as React from "react"

type Theme = "light" | "dark" | "system"
type Ctx = { theme: Theme; resolved: "light" | "dark"; setTheme: (t: Theme) => void }

const ThemeContext = React.createContext<Ctx>({ theme: "system", resolved: "light", setTheme: () => {} })

function read(): Theme {
  try {
    return (localStorage.getItem("wgdash-theme") as Theme) || "system"
  } catch {
    return "system"
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>(read)
  const [systemDark, setSystemDark] = React.useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches)

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])

  const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme
  React.useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark")
  }, [resolved])

  const setTheme = (t: Theme) => {
    setThemeState(t)
    try {
      localStorage.setItem("wgdash-theme", t)
    } catch {
      /* private mode */
    }
  }
  return <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => React.useContext(ThemeContext)
