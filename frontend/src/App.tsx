import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useEffect } from 'react'
import { prewarm } from './lib/api'
import Home from './pages/Home'
import Search from './pages/Search'
import History from './pages/History'
import Login from './pages/Login'
import AuthCallback from './pages/AuthCallback'

export default function App() {
  useEffect(() => {
    prewarm()
  }, [])

  return (
    <BrowserRouter>
      <Toaster theme="dark" position="bottom-right" />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/c/:id" element={<Search />} />
        <Route path="/history" element={<History />} />
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
      </Routes>
    </BrowserRouter>
  )
}
