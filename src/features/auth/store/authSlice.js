import { createSlice } from '@reduxjs/toolkit';
import { sessionService } from '../api/sessionService';

let sessionRevision = 0;

const authSlice = createSlice({
  name: 'auth',
  initialState: sessionService.getInitialSession(),
  reducers: {
    sessionChanged: {
      reducer: (_state, action) => action.payload,
      prepare: (session, options = {}) => ({ payload: session, meta: options }),
    },
  },
});

export const selectSessionStatus = (state) => state.auth.status;
export const selectHasSession = (state) => selectSessionStatus(state) === 'authenticated';
export const selectSessionUser = (state) => state.auth.user;
export const selectCanDemoSignIn = (state) => state.auth.canDemoSignIn;
export const selectCanCustomerSignIn = (state) => state.auth.canCustomerSignIn;

export const startSession = (credentials, action) => async (dispatch) => {
  const session = await sessionService.startSession(credentials, action);
  if (session.status === 'authenticated') {
    sessionRevision++;
    dispatch(authSlice.actions.sessionChanged(session, { claimGuest: true, notifyTabs: true }));
  }
  return session;
};
let logoutInFlight = null;
export const logout = () => (dispatch, getState) => {
  if (logoutInFlight) return logoutInFlight;
  const { canDemoSignIn, canCustomerSignIn } = getState().auth;
  logoutInFlight = sessionService.endSession().then(result => {
    if (result.status === 'anonymous') {
      sessionRevision++;
      dispatch(authSlice.actions.sessionChanged({ ...result, canDemoSignIn, canCustomerSignIn }, { notifyTabs: true }));
    }
    return result;
  }).finally(() => { logoutInFlight = null; });
  return logoutInFlight;
};
export const restoreAuth = () => async (dispatch) => {
  const revision = ++sessionRevision;
  dispatch(authSlice.actions.sessionChanged(sessionService.getInitialSession()));
  const session = await sessionService.restoreSession();
  if (revision === sessionRevision) dispatch(authSlice.actions.sessionChanged(session));
};
export const retryAuth = () => async (dispatch, getState) => {
  if (getState().auth.status !== 'unavailable') return;
  const session = await sessionService.restoreSession();
  if (session.status !== 'unavailable') dispatch(authSlice.actions.sessionChanged(session));
};
export default authSlice.reducer;
