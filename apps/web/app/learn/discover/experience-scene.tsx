import styles from './experience-scene.module.css';

export function ExperienceScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.left}>
        <div className={styles.cube}>
          {[0, 90, 180, 270].map(angle => (
            <span key={angle} style={{ transform: `rotateY(${angle}deg) translateZ(var(--half))` }} />
          ))}
          <span style={{ transform: 'rotateX(90deg) translateZ(var(--half))' }} />
          <span style={{ transform: 'rotateX(-90deg) translateZ(var(--half))' }} />
        </div>
        <div className={styles.orbit}><i /></div>
      </div>
      <div className={styles.right}>
        <div className={styles.globe}>
          <div className={styles.meridians}>
            {[0, 30, 60, 90, 120, 150].map(angle => (
              <span key={angle} style={{ transform: `rotateY(${angle}deg)` }} />
            ))}
          </div>
          {[-60, -30, 0, 30, 60].map(angle => (
            <span key={angle} style={{
              transform: `rotateX(90deg) translateZ(calc(var(--radius) * sin(${angle}deg))) scale(cos(${angle}deg))`,
            }} />
          ))}
        </div>
        <div className={styles.orbit}><i /></div>
      </div>
    </div>
  );
}
