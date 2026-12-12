import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ShieldAlert } from 'lucide-react';

const ProtectedRoute = ({ children, permission, roles }) => {
  const { isAuthenticated, loading, hasPermission, hasAnyRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9]">
        <div className="text-center">
          <div className="spinner w-10 h-10 border-4 mx-auto mb-3"></div>
          <p className="text-sm text-gray-500">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (permission && !hasPermission(permission)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] p-4">
        <div className="text-center max-w-md bg-white p-8 rounded-2xl shadow-card border border-[#e8eaee]">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6 text-zinc-900" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900 mb-2">Access Denied</h1>
          <p className="text-sm text-gray-500 mb-5">
            You don't have permission to access this page.
          </p>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="btn btn-primary"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (roles && roles.length > 0 && !hasAnyRole(roles)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f7f9] p-4">
        <div className="text-center max-w-md bg-white p-8 rounded-2xl shadow-card border border-[#e8eaee]">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6 text-zinc-900" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900 mb-2">Access Denied</h1>
          <p className="text-sm text-gray-500 mb-5">
            Your role doesn't have access to this page.
          </p>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="btn btn-primary"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return children;
};

export default ProtectedRoute;
