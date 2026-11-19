import React, { useEffect, useMemo } from 'react';
import { Float, RoundedBox } from '@react-three/drei';
import { ExtrudeGeometry, Shape } from 'three';

interface FloatingGeometry3DProps {
  width: number;
  depth: number;
}

function makePiGeometry() {
  const shape = new Shape();
  shape.moveTo(-0.4, -0.38);
  shape.lineTo(-0.22, -0.38);
  shape.lineTo(-0.22, 0.13);
  shape.bezierCurveTo(-0.22, 0.31, -0.13, 0.4, 0, 0.4);
  shape.bezierCurveTo(0.13, 0.4, 0.22, 0.31, 0.22, 0.13);
  shape.lineTo(0.22, -0.38);
  shape.lineTo(0.4, -0.38);
  shape.lineTo(0.4, 0.13);
  shape.bezierCurveTo(0.4, 0.54, 0.22, 0.68, 0, 0.68);
  shape.bezierCurveTo(-0.22, 0.68, -0.4, 0.54, -0.4, 0.13);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.035,
    bevelThickness: 0.03,
    curveSegments: 8,
  });
}

export function FloatingGeometry3D({ width, depth }: FloatingGeometry3DProps) {
  const piGeometry = useMemo(makePiGeometry, []);
  const scale = Math.min(width, depth) < 7 ? 0.58 : 1;

  useEffect(() => () => piGeometry.dispose(), [piGeometry]);

  return (
    <group>
      <Float speed={0.7} rotationIntensity={0.08} floatIntensity={0.2}>
        <RoundedBox args={[0.82 * scale, 0.82 * scale, 0.82 * scale]} radius={0.1} smoothness={3} position={[-width * 0.43, 0.82, -depth * 0.39]}>
          <meshBasicMaterial color="#2563EB" transparent opacity={0.12} depthWrite={false} />
        </RoundedBox>
      </Float>
      <Float speed={0.52} rotationIntensity={0.11} floatIntensity={0.23}>
        <mesh position={[width * 0.43, 0.92, -depth * 0.38]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.58 * scale, 0.9 * scale, 4]} />
          <meshBasicMaterial color="#1E3A8A" transparent opacity={0.11} depthWrite={false} />
        </mesh>
      </Float>
      <Float speed={0.64} rotationIntensity={0.06} floatIntensity={0.28}>
        <mesh position={[-width * 0.44, 0.88, depth * 0.38]}>
          <sphereGeometry args={[0.42 * scale, 16, 12]} />
          <meshBasicMaterial color="#22D3EE" transparent opacity={0.13} depthWrite={false} />
        </mesh>
      </Float>
      <Float speed={0.46} rotationIntensity={0.09} floatIntensity={0.22}>
        <mesh position={[width * 0.42, 0.88, depth * 0.4]} rotation={[0, 0, 0.08]}>
          <cylinderGeometry args={[0.32 * scale, 0.32 * scale, 0.8 * scale, 16]} />
          <meshBasicMaterial color="#0891B2" transparent opacity={0.12} depthWrite={false} />
        </mesh>
      </Float>
      <Float speed={0.58} rotationIntensity={0.12} floatIntensity={0.18}>
        <mesh position={[0, 0.78, -depth * 0.43]} rotation={[0.24, 0.2, 0]}>
          <cylinderGeometry args={[0.48 * scale, 0.48 * scale, 0.72 * scale, 3]} />
          <meshBasicMaterial color="#2563EB" transparent opacity={0.09} depthWrite={false} />
        </mesh>
      </Float>
      <Float speed={0.5} rotationIntensity={0.08} floatIntensity={0.24}>
        <mesh geometry={piGeometry} position={[0, 1.05, depth * 0.43]} rotation={[0.14, 0, 0]} scale={0.74 * scale}>
          <meshBasicMaterial color="#FACC15" transparent opacity={0.26} depthWrite={false} />
        </mesh>
      </Float>
    </group>
  );
}
