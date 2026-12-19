import React, { useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { TriageProvider, useTriage } from './context/TriageContext'
import Header from './components/Header'
import Sidebar from './components/Sidebar'
import ToastContainer from './components/Toast'
import Modal from './components/Modal'
import EmergencyAlertModal from './components/EmergencyAlertModal'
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
    alerts,
    activeAlerts,
    unacknowledgedAlertsCount,
    alertModalOpen,
    setAlertModalOpen,
    acknowledgeAlert,
    snoozeAlert,
    simulateEmergency,
    muted,
    toggleMute,
  } = useTriage()

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [resetModalOpen, setResetModalOpen] = useState(false)

  const handleResetConfirm = () => {
    resetAllData()
    setResetModalOpen(false)
  }

  const modalAlerts = activeAlerts.length > 0 ? activeAlerts : alerts.filter((a) => !a.acknowledged)

  return (
    <div className="app-shell">
      <Header
        onMenuClick={() => setSidebarOpen((v) => !v)}
        activeStaff={activeStaff}
        onChangeStaff={setActiveStaff}
        alertCount={unacknowledgedAlertsCount}
        onOpenAlerts={() => setAlertModalOpen(true)}
        muted={muted}
        onToggleMute={toggleMute}
      />

      {unacknowledgedAlertsCount > 0 && (
        <button
          type="button"
          className="alert-banner"
          onClick={() => setAlertModalOpen(true)}
        >
          <span>
            Urgent attention needed: {unacknowledgedAlertsCount} unacknowledged reading alert{unacknowledgedAlertsCount > 1 ? 's' : ''} — readings need staff review.
          </span>
          <span className="alert-banner-action">Open alert queue</span>
        </button>
      )}

      <div className="app-body">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          reassessmentCount={stats.reassessmentCount}
          onSimulateEmergency={simulateEmergency}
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
            <span>CareGuard AI — Emergency Triage</span>
            <span>Decision support only. Staff make the final decision.</span>
          </footer>
        </div>
      </div>

      <EmergencyAlertModal
        alerts={modalAlerts}
        isOpen={alertModalOpen && modalAlerts.length > 0}
        onClose={() => setAlertModalOpen(false)}
        onAcknowledge={acknowledgeAlert}
        onSnooze={(id) => {
          snoozeAlert(id)
          if (activeAlerts.length <= 1) {
            setAlertModalOpen(false)
          }
        }}
      />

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
              Reset data
            </button>
          </>
        }
      >
        <p className="text-muted">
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
