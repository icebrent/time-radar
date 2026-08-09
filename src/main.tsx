import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { TimeRadarDataProvider } from './hooks/useTimeRadarData'

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><TimeRadarDataProvider><App /></TimeRadarDataProvider></React.StrictMode>)
