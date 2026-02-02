import { useState } from 'react'
import { MainLayout } from './components/layout/MainLayout.tsx'
import { ThemeProvider } from './context/ThemeContext.tsx'

function App() {

  return (
    <ThemeProvider>
      <MainLayout />
    </ThemeProvider>
  )
}

export default App
