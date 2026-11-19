import React, { Component, Suspense, useEffect, useMemo, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import type { ThreeElements } from '@react-three/fiber';
import type { Group } from 'three';

const modelAvailability = new Map<string, Promise<boolean>>();

function checkModelAvailability(url: string) {
  const cached = modelAvailability.get(url);
  if (cached) return cached;

  const request = fetch(url, { method: 'HEAD' })
    .then(response => {
      const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
      const isGlb = contentType.includes('model/gltf-binary') || contentType.includes('application/octet-stream');
      return response.ok && isGlb;
    })
    .catch(() => false);
  modelAvailability.set(url, request);
  return request;
}

interface ModelAssetProps {
  name: string;
  fallback: ReactNode;
  position?: [number, number, number];
  scale?: number;
}

interface ModelBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

interface ModelBoundaryState {
  failed: boolean;
}

class ModelBoundary extends Component<ModelBoundaryProps, ModelBoundaryState> {
  state: ModelBoundaryState = { failed: false };

  static getDerivedStateFromError(): ModelBoundaryState {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface LoadedModelProps extends Pick<ModelAssetProps, 'position' | 'scale'> {
  url: string;
}

function LoadedModel({ url, position, scale = 1 }: LoadedModelProps) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => scene.clone() as Group, [scene]);
  const transform: ThreeElements['primitive'] = { object: model, position, scale };

  return <primitive {...transform} />;
}

export function ModelAsset({ name, fallback, position, scale }: ModelAssetProps) {
  const [exists, setExists] = useState(false);
  const encodedName = name.split('/').map(encodeURIComponent).join('/');
  const url = `/models/${encodedName}.glb`;

  useEffect(() => {
    let active = true;
    checkModelAvailability(url).then(available => {
      if (active) setExists(available);
    });

    return () => {
      active = false;
    };
  }, [url]);

  if (!exists) return <>{fallback}</>;

  return (
    <ModelBoundary key={url} fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedModel url={url} position={position} scale={scale} />
      </Suspense>
    </ModelBoundary>
  );
}
