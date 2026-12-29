'use client';
import { createContext, useContext } from 'react';
import type * as T from 'three';

/** How the 3D view is being seen right now. */
export type XRMode = 'none' | 'vr' | 'ar' | 'cardboard';

/** Inside the canvas: the current mode, and the camera the Cardboard view renders from. */
export const XRModeContext = createContext<{ mode: XRMode; camera: T.Camera | null }>({ mode: 'none', camera: null });

export const useXRMode = () => useContext(XRModeContext);
