import { Canvas } from '@react-three/fiber';
import { Bounds, OrbitControls, useGLTF, useAnimations } from '@react-three/drei';
import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
const items: Record<string, string[]> = {
  heart: [
    'Realistic Human Heart',
    'neshallads',
    '3f8072336ce94d18b3d0d055a1ece089',
    'Trace the vessels on the surface. Use the trainer’s section view to compare wall thickness.',
  ],
  fuji: [
    'Mount Fuji Volcano – Japan',
    'Nate Loper 🗺️ ⛏🏺',
    'bb83a647e5a8481d85a4bb33119d40a5',
    'Compare the summit from above and from the side. Which angle best reveals the crater?',
  ],
  gears: [
    'Nautilus Gears Train Mechanism',
    'trinityscsp',
    '2c0b4a262a6c4323997d95920612dfeb',
    'Watch two adjacent gears. Predict the direction of the next one.',
  ],
  engine: [
    '3D Printable Radial Pneumatic Engine',
    'Slava Z',
    '3cbddbecd6c5462391e9936a3ccd7d32',
    'Pause the exploded view. Which parts fit together to guide a piston?',
  ],
};
function ObjectView({ src, play }: { src: string; play: boolean }) {
  const { scene, animations } = useGLTF(src);
  const { actions } = useAnimations(animations, scene);
  useEffect(() => {
    for (const a of Object.values(actions))
      if (a) {
        a.play();
        a.paused = !play;
      }
  }, [actions, play]);
  return <primitive object={scene} dispose={null} />;
}
class Safe extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p>3D unavailable. Follow the trainer’s demonstration.</p>
    ) : (
      this.props.children
    );
  }
}
export default function Model({ name }: { name: string }) {
  const [title, artist, id, prompt] = items[name]!;
  const [play, toggle] = useState(false),
    [reset, setReset] = useState(0),
    [loaded, start] = useState(false);
  return (
    <figure className="lab">
      <strong>{title}</strong>
      <p>{prompt}</p>
      {loaded ? (
        <>
          <div style={{ height: 310 }}>
            <Safe>
              <Canvas
                key={reset}
                dpr={[1, 1.5]}
                camera={{ position: [1, 1, 3] }}
                fallback={<p>Follow the trainer’s demonstration.</p>}
              >
                <hemisphereLight intensity={2.1} />
                <directionalLight position={[4, 6, 3]} intensity={2.4} />
                <Suspense fallback={null}>
                  <Bounds fit clip observe margin={name === 'engine' && play ? 1.85 : 1.12}>
                    <ObjectView src={'/workshops/' + name + '.glb'} play={play} />
                  </Bounds>
                </Suspense>
                <OrbitControls makeDefault enablePan={false} />
              </Canvas>
            </Safe>
          </div>
          <div className="buttons">
            Drag to rotate · Pinch to zoom
            <button className="action secondary" onClick={() => setReset(reset + 1)}>
              Reset view
            </button>
            {['gears', 'engine'].includes(name) && (
              <button className="action" onClick={() => toggle(!play)}>
                {play ? 'Pause' : 'Play motion'}
              </button>
            )}
          </div>
        </>
      ) : (
        <button className="action" onClick={() => start(true)}>
          Explore in 3D
        </button>
      )}
      <figcaption className="text-xs">
        <a href={'https://sketchfab.com/3d-models/' + id} target="_blank" rel="noreferrer">
          {title} by {artist}
        </a>{' '}
        ·{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
      </figcaption>
    </figure>
  );
}
