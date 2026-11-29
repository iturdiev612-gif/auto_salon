import { useEffect, useState } from 'react';
import AuthPage from './AuthPage.jsx';
import { api } from '../lib/api.js';

export default function OwnerAccessPage(props) {
  const [firstSetup, setFirstSetup] = useState(false);
  useEffect(() => {
    let active = true;
    api('/api/health')
      .then((status) => {
        if (active) setFirstSetup(status.owner === false);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <AuthPage {...props} ownerOnly setupPath={firstSetup ? '/owner/access/setup' : undefined} />
  );
}
