import React, { useEffect, useRef, useState } from 'react';
import { Hands } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { HAND_CONNECTIONS } from '@mediapipe/hands';
import './HandGuitar.css';

const HandGuitar = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0);
  const [activeFingers, setActiveFingers] = useState([false, false, false, false, false]);
  const [audioLoaded, setAudioLoaded] = useState(false);
  
  const fingerNames = ['Pouce', 'Index', 'Majeur', 'Annulaire', 'Auriculaire'];
  const fingerColors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8'];
  
  // Références pour les fichiers audio
  const audioRefs = useRef([]);
  const handsRef = useRef(null);
  const cameraRef = useRef(null);
  const playingRef = useRef([false, false, false, false, false]);

  useEffect(() => {
    // Charger les 5 fichiers audio
    const audioFiles = [
      '/audio/udune-maastik.mp3',
      '/audio/kuma-metsas.mp3',
      '/audio/jethro.mp3',
      '/audio/sciencenet-theme.mp3',
      '/audio/gotta-keep-on-movin.mp3'
    ];

    audioFiles.forEach((src, i) => {
      const audio = new Audio(src);
      audio.loop = true;
      audio.volume = 0;
      audio.preload = 'auto';
      
      // Charger l'audio
      audio.load();
      
      audio.addEventListener('canplaythrough', () => {
        if (i === audioFiles.length - 1) {
          setAudioLoaded(true);
        }
      });

      audio.addEventListener('error', (e) => {
        console.error(`Erreur de chargement audio ${i}:`, e);
      });

      audioRefs.current[i] = audio;
    });

    return () => {
      audioRefs.current.forEach(audio => {
        if (audio) {
          audio.pause();
          audio.src = '';
        }
      });
    };
  }, []);

  const distance = (p1, p2) => {
    return Math.sqrt(
      Math.pow(p1.x - p2.x, 2) +
      Math.pow(p1.y - p2.y, 2) +
      Math.pow(p1.z - p2.z, 2)
    );
  };

  const getFingersUp = (landmarks) => {
    const fingers = [0, 0, 0, 0, 0];
    if (landmarks[4].x < landmarks[3].x) fingers[0] = 1;
    
    const fingerTips = [8, 12, 16, 20];
    const fingerPips = [6, 10, 14, 18];
    
    for (let i = 0; i < 4; i++) {
      if (landmarks[fingerTips[i]].y < landmarks[fingerPips[i]].y) {
        fingers[i + 1] = 1;
      }
    }
    return fingers;
  };

  const onResults = (results) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    let currentVolume = 0;
    let fingersUp = [0, 0, 0, 0, 0];
    
    if (results.multiHandLandmarks && results.multiHandedness) {
      for (let i = 0; i < results.multiHandLandmarks.length; i++) {
        const landmarks = results.multiHandLandmarks[i];
        const handedness = results.multiHandedness[i].label;
        
        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {color: '#00FF00', lineWidth: 2});
        drawLandmarks(ctx, landmarks, {color: '#FF0000', lineWidth: 1, radius: 3});
        
        // Main droite : joue les notes
        if (handedness === 'Right') {
          fingersUp = getFingersUp(landmarks);
          
          for (let j = 0; j < 5; j++) {
            const audio = audioRefs.current[j];
            if (!audio) continue;

            if (fingersUp[j] === 1 && !playingRef.current[j]) {
              // Démarrer l'audio
              audio.currentTime = 0;
              audio.play().catch(e => console.error(`Erreur play ${j}:`, e));
              playingRef.current[j] = true;
            } else if (fingersUp[j] === 0 && playingRef.current[j]) {
              // Arrêter l'audio
              audio.pause();
              audio.currentTime = 0;
              playingRef.current[j] = false;
            }
          }
        }
        
        // Main gauche : contrôle le volume
        if (handedness === 'Left') {
          const thumb = landmarks[4];
          const index = landmarks[8];
          const dist = distance(thumb, index);
          currentVolume = Math.min(Math.max(dist * 5, 0), 1);
          
          // Appliquer le volume à tous les audios
          audioRefs.current.forEach(audio => {
            if (audio) {
              audio.volume = currentVolume;
            }
          });
        }
      }
    } else {
      // Aucune main détectée, arrêter tous les sons
      for (let j = 0; j < 5; j++) {
        if (playingRef.current[j]) {
          const audio = audioRefs.current[j];
          if (audio) {
            audio.pause();
            audio.currentTime = 0;
          }
          playingRef.current[j] = false;
        }
      }
    }
    
    setVolume(currentVolume);
    setActiveFingers(fingersUp.map(f => f === 1));
  };

  const togglePlay = async () => {
    if (!isPlaying) {
      if (!audioLoaded) {
        alert('Les fichiers audio sont en cours de chargement...');
        return;
      }

      handsRef.current = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
      });
      
      handsRef.current.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6
      });
      
      handsRef.current.onResults(onResults);
      
      cameraRef.current = new Camera(videoRef.current, {
        onFrame: async () => {
          await handsRef.current.send({image: videoRef.current});
        },
        width: 1280,
        height: 720
      });
      
      await cameraRef.current.start();
      setIsPlaying(true);
    } else {
      if (cameraRef.current) {
        cameraRef.current.stop();
      }
      
      // Arrêter tous les audios
      audioRefs.current.forEach((audio, i) => {
        if (audio && playingRef.current[i]) {
          audio.pause();
          audio.currentTime = 0;
          playingRef.current[i] = false;
        }
      });
      
      setIsPlaying(false);
    }
  };

  return (
    <div className="hand-guitar-container">
      <header className="header">
        <div className="logo">
          <div className="logo-icon">🎸</div>
          <div>
            <h1>Hand Guitar</h1>
            <p className="subtitle">Jouez de la musique avec vos mains</p>
          </div>
        </div>
        <div className={`status ${audioLoaded ? 'loaded' : 'loading'}`}>
          {audioLoaded ? '✓ Audio chargé' : '⏳ Chargement audio...'}
        </div>
      </header>

      <div className="main-content">
        <div className="video-section">
          <div className="video-header">
            <h2>🎥 Caméra en direct</h2>
            <button 
              onClick={togglePlay} 
              className={`btn ${isPlaying ? 'btn-danger' : 'btn-primary'}`}
              disabled={!audioLoaded}
            >
              {isPlaying ? '⏸️ Arrêter' : '▶️ Démarrer'}
            </button>
          </div>
          <div className="video-container">
            <video ref={videoRef} autoPlay playsInline />
            <canvas ref={canvasRef} />
            {!isPlaying && (
              <div className="video-placeholder">
                <div className="video-placeholder-icon">✋</div>
                <p>Cliquez sur Démarrer pour commencer</p>
                {!audioLoaded && <p style={{fontSize: '14px', marginTop: '10px'}}>Chargement des fichiers audio...</p>}
              </div>
            )}
            <div className="volume-overlay">
              <div className="volume-bar">
                <div className="volume-fill" style={{height: `${volume * 100}%`}} />
              </div>
            </div>
          </div>
        </div>

        <div className="sidebar">
          <div className="panel">
            <h3>🔊 Volume</h3>
            <p className="panel-subtitle">Main gauche (pouce-index)</p>
            <div className="volume-value">{Math.round(volume * 100)}%</div>
            <div className="volume-progress">
              <div className="volume-progress-fill" style={{width: `${volume * 100}%`}} />
            </div>
          </div>

          <div className="panel">
            <h3>✋ Doigts actifs</h3>
            <p className="panel-subtitle">Main droite</p>
            <div className="finger-list">
              {fingerNames.map((name, i) => (
                <div key={i} className="finger-item">
                  <div 
                    className={`finger-dot ${activeFingers[i] ? 'active' : 'inactive'}`}
                    style={{backgroundColor: fingerColors[i]}}
                  />
                  <span className="finger-name">{name}</span>
                  {activeFingers[i] && (
                    <span className="finger-badge">Actif</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="panel instructions">
            <h3>ℹ️ Instructions</h3>
            <ul className="instruction-list">
              <li><strong>Main droite :</strong> Levez vos doigts pour jouer les notes</li>
              <li><strong>Main gauche :</strong> Rapprochez pouce et index pour contrôler le volume</li>
              <li>Chaque doigt joue un fichier audio différent</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HandGuitar;