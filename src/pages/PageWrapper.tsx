import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SocketProvider } from "../context/socket";
import { useThemeMode } from '../context/theme-provider';
import MaxunLogo from "../assets/maxunlogo.png";
import { BrowserDimensionsProvider } from "../context/browserDimensions";
import { AuthProvider } from '../context/auth';
import { useGlobalInfoStore } from "../context/globalInfo";
import { AlertSnackbar } from "../components/ui/AlertSnackbar";
import Login from './Login';
import UserRoute from '../routes/userRoute';
import { Routes, Route, useNavigate, Navigate } from 'react-router-dom';
import { Box } from '@mui/material';

// Route-level code splitting: only the login screen is needed by signed-out
// visitors, so the heavy authenticated surfaces load on demand.
const NavBar = lazy(() => import("../components/dashboard/NavBar").then((m) => ({ default: m.NavBar })));
const RecordingPage = lazy(() => import("./RecordingPage").then((m) => ({ default: m.RecordingPage })));
const MainPage = lazy(() => import("./MainPage").then((m) => ({ default: m.MainPage })));
const Register = lazy(() => import('./Register'));
const NotFoundPage = lazy(() => import('../components/dashboard/NotFound').then((m) => ({ default: m.NotFoundPage })));
const RobotCreate = lazy(() => import('../components/robot/pages/RobotCreate'));

// Lightweight stand-in for the navigation bar while its module loads, so the
// header area keeps its size and the content below it does not shift.
const NavBarFallback = ({ darkMode }: { darkMode: boolean }) => (
  <div style={{
    backgroundColor: darkMode ? '#000000' : '#ffffff',
    padding: '5px',
    display: 'flex',
    borderBottom: `1px solid ${darkMode ? '#000000' : '#e0e0e0'}`,
  }}>
    <img src={MaxunLogo} width={46} height={39} style={{ borderRadius: '5px', margin: '5px 0px 5px 15px' }} alt="" />
    <div style={{ padding: '11px' }}>
      <b style={{ color: darkMode ? '#ffffff' : '#3f4853', fontSize: '1.2em' }}>Maxun</b>
    </div>
  </div>
);

export const PageWrapper = () => {
  const [open, setOpen] = useState(false);
  const [isRecordingMode, setIsRecordingMode] = useState(false);
  const { t } = useTranslation();
  const { darkMode } = useThemeMode();

  const navigate = useNavigate();

  const { browserId, setBrowserId, notification, notify, recordingName, setRecordingName, recordingId, setRecordingId, setRecordingUrl } = useGlobalInfoStore();

  const handleEditRecording = (recordingId: string, fileName: string) => {
    setRecordingName(fileName);
    setRecordingId(recordingId);
    setBrowserId('new-recording');
    navigate('/recording');
  }

  const isNotification = (): boolean => {
    if (notification.isOpen && !open) {
      setOpen(true);
    }
    return notification.isOpen;
  }

  /**
   * Get the current tab's state from session storage
   */
  const getTabState = (key: string): string | null => {
    try {
      const value = window.sessionStorage.getItem(key);
      return value;
    } catch (error) {
      return null;
    }
  };

  useEffect(() => {
    const tabMode = getTabState('tabMode');
    const urlParams = new URLSearchParams(window.location.search);
    const sessionParam = urlParams.get('session');
    const storedSessionId = getTabState('recordingSessionId');
    const storedRecordingUrl = getTabState('recordingUrl');

    if (location.pathname === '/recording-setup' && sessionParam && sessionParam === storedSessionId) {
      setBrowserId('new-recording');
      setRecordingName('');
      setRecordingId('');

      if (storedRecordingUrl) {
        setRecordingUrl(storedRecordingUrl);
      }

      navigate('/recording');
    }
    else if (location.pathname === '/recording' ||
      (getTabState('nextTabIsRecording') === 'true' && sessionParam === storedSessionId)) {
      setIsRecordingMode(true);

      if (location.pathname !== '/recording') {
        navigate('/recording');
      }

      window.sessionStorage.removeItem('nextTabIsRecording');
    } else if (tabMode === 'main') {
      console.log('Tab is in main application mode');
    } else {
      const id = getTabState('browserId');
      if (id === 'new-recording' || location.pathname === '/recording') {
        setIsRecordingMode(true);
      }
    }
  }, [location.pathname, navigate, setBrowserId, setRecordingId, setRecordingName, setRecordingUrl]);

  useEffect(() => {
    const channel = new BroadcastChannel('maxun-recording');
    channel.onmessage = (event) => {
      if (event.data?.type === 'recording-timeout') {
        notify('warning', t('browser_recording.notifications.timeout_discarded'));
        const originPage = window.sessionStorage.getItem('recordingOriginPage');
        window.sessionStorage.removeItem('recordingOriginPage');
        navigate(originPage || '/robots');
      }
    };
    return () => {
      channel.close();
    };
  }, [notify, t, navigate]);

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';
  const isRecordingPage = location.pathname === '/recording';

  return (
    <div>
      <AuthProvider>
        <SocketProvider>
          <React.Fragment>
            {/* Show NavBar only for main app pages, not for recording pages */}
            {!isRecordingPage && (
              <Box sx={{
                position: 'sticky',
                top: 0,
                zIndex: 1100,
                backgroundColor: 'background.paper'
              }}>
                <Suspense fallback={<NavBarFallback darkMode={darkMode} />}>
                  <NavBar recordingName={recordingName} isRecording={false} />
                </Suspense>
              </Box>
            )}
            <Box sx={{
              display: 'block',
              minHeight: isAuthPage ? '100vh' : 'calc(100vh - 64px)'
            }}>
              <Suspense fallback={null}>
              <Routes>
                <Route element={<UserRoute />}>
                  <Route path="/" element={<Navigate to="/robots" replace />} />
                  <Route path="/robots/create" element={<RobotCreate />} />
                  <Route path="/robots/*" element={<MainPage handleEditRecording={handleEditRecording} initialContent="robots" />} />
                  <Route path="/runs/*" element={<MainPage handleEditRecording={handleEditRecording} initialContent="runs" />} />
                  <Route path="/proxy" element={<MainPage handleEditRecording={handleEditRecording} initialContent="proxy" />} />
                  <Route path="/apikey" element={<MainPage handleEditRecording={handleEditRecording} initialContent="apikey" />} />
                </Route>
                <Route element={<UserRoute />}>
                  <Route path="/recording" element={
                    <BrowserDimensionsProvider>
                      <RecordingPage recordingName={recordingName} />
                    </BrowserDimensionsProvider>
                  } />
                </Route>
                <Route
                  path="/login"
                  element={<Login />}
                />
                <Route
                  path="/register"
                  element={<Register />}
                />
                <Route
                  path="/recording-setup"
                  element={<div />}
                />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
              </Suspense>
            </Box>
          </React.Fragment>
        </SocketProvider>
      </AuthProvider>
      {isNotification() ?
        <AlertSnackbar severity={notification.severity}
          message={notification.message}
          isOpen={notification.isOpen} />
        : null
      }
    </div>
  );
}
