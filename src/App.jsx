import React, { useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { TriageProvider, useTriage } from './context/TriageContext'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import ToastContainer from './components/Toast'
import Modal from './components/Modal'
import Dashboard from './pages/Dashboard'
import PatientDetails from './pages/PatientDetails'
import Registration from './pages/Registration'
import Monitoring from './pages/Monitoring'
import MonitoringHistory from './pages/MonitoringHistory'
import StaffReview from './pages/StaffReview'
import AuditHistory from './pages/AuditHistory'

function AppShell() {
  const {
    stats,
    activeStaff,
    setActiveStaff,
    toasts,
    dismissToast,
    resetAllData,
  } = useTriage()

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [resetModalOpen, setResetModalOpen] = useState(false)

  const handleResetConfirm = () => {
    resetAllData()
    setResetModalOpen(false)
  }

  return (
    <div className="app-shell">
      <Header
        onMenuClick={() => setSidebarOpen((v) => !v)}
        activeStaff={activeStaff}
        onChangeStaff={setActiveStaff}
      />

      <div className="app-body">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          reassessmentCount={stats.reassessmentCount}
          onResetDemo={() => setResetModalOpen(true)}
        />

        <div className="app-main-wrap">
          <main className="app-main">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/patients/:patientId" element={<PatientDetails />} />
              <Route path="/register" element={<Registration />} />
              <Route path="/monitoring" element={<Monitoring />} />
              <Route path="/monitoring-history" element={<MonitoringHistory />} />
              <Route path="/review" element={<StaffReview />} />
              <Route path="/audit" element={<AuditHistory />} />
              <Route path="*" element={<Dashboard />} />
            </Routes>
          </main>

          <footer className="app-footer">
            <span>CareGuard AI — Emergency Triage and Dynamic Patient Monitoring System</span>
            <span>Decision support prototype · Staff retain all final clinical decisions</span>
          </footer>
        </div>
      </div>

      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset local data?"
        subtitle="Clears session changes in LocalStorage and restores initial fixture records."
        size="sm"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setResetModalOpen(false)}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={handleResetConfirm}>
              Reset Data
            </button>
          </>
        }
      >
        <p style={{ lineHeight: 1.5, color: '#707B85' }}>
          Any newly registered patients, monitoring updates, and audit entries stored in LocalStorage for this session will be cleared.
        </p>
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <TriageProvider>
        <AppShell />
      </TriageProvider>
    </BrowserRouter>
  )
}
