import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { BoxGeometry, Color, InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import { Trophy } from 'lucide-react';
import { ModelAsset } from './ModelAsset';

interface ConfettiPiece {
  x: number;
  y: number;
  speed: number;
  rotation: number;
  rotationSpeed: number;
  color: Color;
}

function ConfettiInstances() {
  const mesh = useRef<InstancedMesh>(null);
  const helper = useMemo(() => new Object3D(), []);
  const pieces = useMemo<ConfettiPiece[]>(() => Array.from({ length: 28 }, (_, index) => {
    const seed = index * 7919 + 31;
    return {
      x: ((seed % 101) / 100 - 0.5) * 3.4,
      y: ((seed * 7 % 97) / 96 - 0.5) * 2.4,
      speed: 0.22 + (seed % 11) * 0.035,
      rotation: (seed % 7) * 0.4,
      rotationSpeed: 0.3 + (seed % 9) * 0.08,
      color: new Color(index % 3 === 0 ? '#FACC15' : index % 2 === 0 ? '#2563EB' : '#60A5FA'),
    };
  }), []);

  useEffect(() => {
    if (!mesh.current) return;
    pieces.forEach((piece, index) => mesh.current?.setColorAt(index, piece.color));
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [pieces]);

  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const elapsed = clock.elapsedTime;
    pieces.forEach((piece, index) => {
      const wrappedY = ((piece.y - elapsed * piece.speed + 1.5) % 3) - 1.5;
      helper.position.set(piece.x, wrappedY, -0.3);
      helper.rotation.set(piece.rotation + elapsed * piece.rotationSpeed, elapsed * 0.12, piece.rotation);
      helper.scale.set(0.055, 0.11, 0.025);
      helper.updateMatrix();
      mesh.current?.setMatrixAt(index, helper.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => new MeshStandardMaterial({ roughness: 0.72, metalness: 0 }), []);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  return <instancedMesh ref={mesh} args={[geometry, material, pieces.length]} frustumCulled={false} />;
}

function ProceduralTrophy() {
  return (
    <group position={[0, -0.08, 0]} scale={0.78}>
      <mesh position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.22, 0.5, 18]} />
        <meshStandardMaterial color="#FACC15" roughness={0.38} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <torusGeometry args={[0.34, 0.045, 8, 24]} />
        <meshStandardMaterial color="#EAB308" roughness={0.42} metalness={0.12} />
      </mesh>
      <mesh position={[-0.34, 0.42, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.2, 0.045, 7, 18, Math.PI]} />
        <meshStandardMaterial color="#EAB308" roughness={0.4} metalness={0.12} />
      </mesh>
      <mesh position={[0.34, 0.42, 0]} rotation={[0, Math.PI, Math.PI / 2]}>
        <torusGeometry args={[0.2, 0.045, 7, 18, Math.PI]} />
        <meshStandardMaterial color="#EAB308" roughness={0.4} metalness={0.12} />
      </mesh>
      <RoundedBox args={[0.14, 0.34, 0.14]} radius={0.035} smoothness={3} position={[0, -0.02, 0]}>
        <meshStandardMaterial color="#FACC15" roughness={0.42} metalness={0.12} />
      </RoundedBox>
      <RoundedBox args={[0.55, 0.12, 0.34]} radius={0.035} smoothness={3} position={[0, -0.24, 0]}>
        <meshStandardMaterial color="#2563EB" roughness={0.52} metalness={0.05} />
      </RoundedBox>
      <RoundedBox args={[0.82, 0.14, 0.46]} radius={0.04} smoothness={3} position={[0, -0.36, 0]}>
        <meshStandardMaterial color="#1E3A8A" roughness={0.58} metalness={0.04} />
      </RoundedBox>
    </group>
  );
}

function ResultScene({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <>
      <ambientLight intensity={1.2} />
      <directionalLight position={[-2, 4, 5]} intensity={1.4} />
      <pointLight position={[1, 1.5, 2]} intensity={0.8} color="#FACC15" />
      <ModelAsset name="trophy" fallback={<ProceduralTrophy />} />
      {!reducedMotion && <ConfettiInstances />}
    </>
  );
}

export function ResultScene3D() {
  const [webglAvailable, setWebglAvailable] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(media.matches);
    media.addEventListener('change', updatePreference);
    try {
      const canvas = document.createElement('canvas');
      setWebglAvailable(Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl')));
    } catch {
      setWebglAvailable(false);
    }
    return () => media.removeEventListener('change', updatePreference);
  }, []);

  if (!webglAvailable) {
    return <Trophy className="result-3d-fallback" size={40} aria-hidden="true" />;
  }

  return (
    <div className="result-3d-emblem" aria-hidden="true">
      <Canvas frameloop={reducedMotion ? 'demand' : 'always'} camera={{ position: [0, 0, 4.4], fov: 44 }} dpr={1} gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}>
        <ResultScene reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}
