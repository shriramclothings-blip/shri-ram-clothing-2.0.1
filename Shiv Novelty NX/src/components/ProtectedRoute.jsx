import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, roles, permissions, requireAllPermissions = false }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
        <div className="spinner" />
      </div>
    );
  }

  const isPrivilegedRoute = Array.isArray(roles) && roles.length > 0;
  // Never expose admin/internal access walls or login redirects to normal customers
  if (!user) {
    if (isPrivilegedRoute) {
      return (
        <main style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 48, fontWeight: 900, color: '#0F2142', margin: 0 }}>404</h1>
          <p style={{ fontSize: 14, color: '#64748B', marginTop: 8 }}>The page you are looking for does not exist or has been moved.</p>
          <Link to="/" style={{ marginTop: 20, padding: '10px 24px', borderRadius: 999, background: '#0F2142', color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
            Back to Home
          </Link>
        </main>
      );
    }
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <main style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 48, fontWeight: 900, color: '#0F2142', margin: 0 }}>404</h1>
        <p style={{ fontSize: 14, color: '#64748B', marginTop: 8 }}>The page you are looking for does not exist or has been moved.</p>
        <Link to="/" style={{ marginTop: 20, padding: '10px 24px', borderRadius: 999, background: '#0F2142', color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
          Back to Home
        </Link>
      </main>
    );
  }

  if (permissions?.length) {
    const userPermissions = user.permissions || [];
    const hasPermission = requireAllPermissions
      ? permissions.every((permission) => userPermissions.includes(permission))
      : permissions.some((permission) => userPermissions.includes(permission));
    if (!hasPermission) {
      return (
        <main style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 48, fontWeight: 900, color: '#0F2142', margin: 0 }}>404</h1>
          <p style={{ fontSize: 14, color: '#64748B', marginTop: 8 }}>The page you are looking for does not exist or has been moved.</p>
          <Link to="/" style={{ marginTop: 20, padding: '10px 24px', borderRadius: 999, background: '#0F2142', color: '#fff', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
            Back to Home
          </Link>
        </main>
      );
    }
  }
  return children;
}
