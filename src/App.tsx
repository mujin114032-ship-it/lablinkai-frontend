import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import FileList from './pages/FileList';
import RecycleBin from './pages/RecycleBin';
import SharedSpace from './pages/SharedSpace';
import Login from './pages/Login';

// 路由守卫
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const token = localStorage.getItem('token');
  return token ? children : <Navigate to="/login" replace />;
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* 1. 登录页：独立路由，不包裹 MainLayout */}
        <Route path="/login" element={<Login />} />

        {/* 2. 主页面：包裹 MainLayout 和守卫 */}
        <Route path="/" element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }>
          <Route index element={<FileList />} />
          <Route path="files" element={<FileList />} />
          <Route path="recycle" element={<RecycleBin />} />
          <Route path="share" element={<SharedSpace />} />
        </Route>

        {/* 3. 兜底：其他路径重定向到首页 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
