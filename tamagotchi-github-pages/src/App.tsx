import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import {
  Box3,
  Group,
  Object3D,
  SRGBColorSpace,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useLoader } from "@react-three/fiber";

const MODEL_URL = `${import.meta.env.BASE_URL}assets/tamagotchi.glb`;
const MAX_TILT = (15 * Math.PI) / 180;
const VIDEO_MOTION = [
  { x: -18, y: 10, rx: -6, ry: 9 },
  { x: 12, y: -16, rx: 9, ry: 5 },
  { x: -8, y: -11, rx: -5, ry: -11 },
  { x: 20, y: 7, rx: 7, ry: 12 },
  { x: -14, y: 17, rx: -10, ry: 7 },
];
const ADVERT_POSITIONS = [
  { left: 65, top: 61 },
  { left: 8, top: 34 },
  { left: 36, top: 46 },
  { left: 12, top: 66 },
  { left: 62, top: 29 },
  { left: 44, top: 69 },
];
const ADVERT_IMAGES = [
  "advert-portrait.png",
  "advert-portrait-2.png",
  "advert-portrait-3.png",
];
const textTouchTimers = new WeakMap<HTMLElement, number>();
let logoTouchTimer: number | undefined;

type RotationTarget = {
  x: number;
  y: number;
};

function updateVideoMotion(viewer: HTMLElement, x: number, y: number) {
  viewer.querySelectorAll<HTMLElement>(".video-tile").forEach((tile, index) => {
    const motion = VIDEO_MOTION[index];
    if (!motion) return;

    tile.style.setProperty("--tile-x", `${x * motion.x}px`);
    tile.style.setProperty("--tile-y", `${y * motion.y}px`);
    tile.style.setProperty("--tile-rx", `${y * motion.rx}deg`);
    tile.style.setProperty("--tile-ry", `${x * motion.ry}deg`);
  });
}

function updateTextReaction(target: EventTarget | null, clientX: number, clientY: number) {
  if (!(target instanceof Element)) return null;
  const text = target.closest<HTMLElement>("[data-reactive-text]");
  if (!text) return null;

  const bounds = text.getBoundingClientRect();
  const x = ((clientX - bounds.left) / Math.max(bounds.width, 1)) * 2 - 1;
  const y = ((clientY - bounds.top) / Math.max(bounds.height, 1)) * 2 - 1;
  const intensity = Math.min(1, Math.hypot(x, y) * 0.55);

  text.style.setProperty("--text-shift-x", `${x * 0.7}px`);
  text.style.setProperty("--text-shift-y", `${y * 0.45}px`);
  text.style.setProperty("--text-blur", `${1.5 + intensity * 0.85}px`);
  return text;
}

function triggerTouchTextReaction(text: HTMLElement) {
  const previousTimer = textTouchTimers.get(text);
  if (previousTimer) window.clearTimeout(previousTimer);

  text.classList.add("is-reacting");
  const timer = window.setTimeout(() => {
    text.classList.remove("is-reacting");
    textTouchTimers.delete(text);
  }, 650);
  textTouchTimers.set(text, timer);
}

function resetLogoReaction(viewer: HTMLElement) {
  viewer
    .querySelectorAll<HTMLElement>("[data-logo-character]")
    .forEach((character) => {
      character.style.setProperty("--char-blur", "0px");
      character.style.setProperty("--char-glow-size", "0px");
      character.style.setProperty("--char-glow-alpha", "0");
      character.style.setProperty("--char-shift-y", "0px");
      character.style.setProperty("--char-skew", "0deg");
    });
}

function updateLogoReaction(viewer: HTMLElement, clientX: number, clientY: number) {
  const logo = viewer.querySelector<HTMLElement>("[data-character-logo]");
  if (!logo) return false;

  const logoBounds = logo.getBoundingClientRect();
  const isNearLogo =
    clientX >= logoBounds.left - 12 &&
    clientX <= logoBounds.right + 12 &&
    clientY >= logoBounds.top - 12 &&
    clientY <= logoBounds.bottom + 12;

  if (!isNearLogo) {
    resetLogoReaction(viewer);
    return false;
  }

  logo
    .querySelectorAll<HTMLElement>("[data-logo-character]")
    .forEach((character) => {
      const bounds = character.getBoundingClientRect();
      const centerX = bounds.left + bounds.width / 2;
      const centerY = bounds.top + bounds.height / 2;
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      const radius = Math.max(48, bounds.height * 0.78);
      const proximity = Math.max(0, 1 - Math.hypot(dx, dy) / radius);
      const intensity = proximity * proximity * (3 - 2 * proximity);

      character.style.setProperty("--char-blur", `${intensity * 2.7}px`);
      character.style.setProperty(
        "--char-glow-size",
        `${intensity * 11}px`,
      );
      character.style.setProperty(
        "--char-glow-alpha",
        `${intensity * 0.52}`,
      );
      character.style.setProperty(
        "--char-shift-y",
        `${(dy / radius) * intensity * 0.9}px`,
      );
      character.style.setProperty(
        "--char-skew",
        `${(dx / radius) * intensity * -1.15}deg`,
      );
    });

  return true;
}

function HoverTilt({
  container,
  target,
  enabled,
}: {
  container: RefObject<HTMLElement | null>;
  target: RefObject<Group | null>;
  enabled: boolean;
}) {
  const desired = useRef<RotationTarget>({ x: 0, y: 0 });

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    const reset = () => {
      desired.current.x = 0;
      desired.current.y = 0;
    };

    const updateFromPoint = (clientX: number, clientY: number) => {
      if (!enabled) {
        reset();
        return;
      }

      const bounds = element.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;

      const inside =
        clientX >= bounds.left &&
        clientX <= bounds.right &&
        clientY >= bounds.top &&
        clientY <= bounds.bottom;

      if (!inside) {
        reset();
        return;
      }

      const nx = ((clientX - bounds.left) / bounds.width) * 2 - 1;
      const ny = ((clientY - bounds.top) / bounds.height) * 2 - 1;

      desired.current.x =
        -Math.max(-1, Math.min(1, ny)) * MAX_TILT;
      desired.current.y =
        Math.max(-1, Math.min(1, nx)) * MAX_TILT;
    };

    const onPointerMove = (event: PointerEvent) =>
      updateFromPoint(event.clientX, event.clientY);
    const onMouseMove = (event: MouseEvent) =>
      updateFromPoint(event.clientX, event.clientY);
    const onEnter = (event: PointerEvent) =>
      updateFromPoint(event.clientX, event.clientY);
    const onLeave = () => reset();

    // Listen on the viewer itself (the primary path), with window listeners
    // as a fallback for embedded preview environments.
    element.addEventListener("pointerenter", onEnter);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("mousemove", onMouseMove);
    element.addEventListener("pointerleave", onLeave);
    element.addEventListener("mouseleave", onLeave);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("blur", onLeave);

    return () => {
      element.removeEventListener("pointerenter", onEnter);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("mousemove", onMouseMove);
      element.removeEventListener("pointerleave", onLeave);
      element.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("blur", onLeave);
    };
  }, [container, enabled]);

  useFrame((_, delta) => {
    const group = target.current;
    if (!group) return;

    const easing = 1 - Math.exp(-8 * delta);
    group.rotation.x +=
      (desired.current.x - group.rotation.x) * easing;
    group.rotation.y +=
      (desired.current.y - group.rotation.y) * easing;
  });

  return null;
}

function CameraRig({ focused }: { focused: boolean }) {
  const lookAtY = useRef(0);

  useFrame(({ camera }, delta) => {
    const easing = 1 - Math.exp(-4.5 * delta);
    const targetZ = focused ? 2.15 : 5.5;
    const targetY = focused ? 0.15 : 0.35;
    const targetLookAtY = focused ? -0.42 : 0;

    camera.position.z += (targetZ - camera.position.z) * easing;
    camera.position.y += (targetY - camera.position.y) * easing;
    lookAtY.current += (targetLookAtY - lookAtY.current) * easing;
    camera.lookAt(0, lookAtY.current, 0);
  });

  return null;
}

function TamagotchiModel() {
  const gltf = useLoader(GLTFLoader, MODEL_URL);

  const normalizedScene = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const bounds = new Box3().setFromObject(scene);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    const largestAxis = Math.max(size.x, size.y, size.z);
    const scale = largestAxis > 0 ? 1.8 / largestAxis : 1;

    scene.scale.setScalar(scale);
    scene.position.set(
      -center.x * scale,
      -center.y * scale,
      -center.z * scale,
    );
    scene.updateMatrixWorld(true);

    scene.traverse((child: Object3D) => {
      if ("isMesh" in child) {
        const mesh = child as Object3D & {
          castShadow: boolean;
          receiveShadow: boolean;
        };
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    return scene;
  }, [gltf.scene]);

  return <primitive object={normalizedScene} dispose={null} />;
}

function Scene({
  container,
  focused,
  onActivate,
}: {
  container: RefObject<HTMLElement | null>;
  focused: boolean;
  onActivate: () => void;
}) {
  const rotationGroup = useRef<Group>(null);

  return (
    <>
      <ambientLight intensity={0.72} />
      <hemisphereLight args={["#f4f7ff", "#454038", 1.35]} />
      <directionalLight
        castShadow
        color="#fff8ec"
        intensity={3.5}
        position={[4, 6, 5]}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0001}
      />
      <pointLight color="#b9d4ff" intensity={15} position={[-4, 1, 3]} />
      <pointLight color="#fff0d0" intensity={10} position={[2, -2, -4]} />

      <group position={[0, 0, 0]}>
        <group
          ref={rotationGroup}
          onClick={(event) => {
            event.stopPropagation();
            onActivate();
          }}
        >
          <Suspense fallback={null}>
            <TamagotchiModel />
          </Suspense>
        </group>

        <ContactShadows
          position={[0, -0.95, 0]}
          opacity={0.26}
          scale={7}
          blur={2.6}
          far={4}
        />
      </group>

      <HoverTilt
        container={container}
        target={rotationGroup}
        enabled
      />
      <CameraRig focused={focused} />
    </>
  );
}

function AccueilView({
  onBack,
  onOpenCart,
}: {
  onBack: () => void;
  onOpenCart: () => void;
}) {
  const products = ["cd", "t-shirts", "vinyles"];
  const [isAdvertVisible, setAdvertVisible] = useState(false);
  const [advertCycle, setAdvertCycle] = useState(0);
  const [advertPositionIndex, setAdvertPositionIndex] = useState(0);
  const [advertImageIndex, setAdvertImageIndex] = useState(0);
  const [advertOffset, setAdvertOffset] = useState({ x: 0, y: 0 });
  const advertRef = useRef<HTMLElement>(null);
  const advertDrag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);
  const [isVideoAdvertVisible, setVideoAdvertVisible] = useState(false);
  const [videoAdvertCycle, setVideoAdvertCycle] = useState(0);
  const [videoAdvertPositionIndex, setVideoAdvertPositionIndex] = useState(3);
  const [videoAdvertOffset, setVideoAdvertOffset] = useState({ x: 0, y: 0 });
  const videoAdvertRef = useRef<HTMLElement>(null);
  const advertVideoRef = useRef<HTMLVideoElement>(null);
  const videoExcerptTimer = useRef<number | null>(null);
  const videoAdvertDrag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  useEffect(() => {
    const delay =
      advertCycle === 0
        ? 700 + Math.random() * 1800
        : 500 + Math.random() * 1400;
    const timer = window.setTimeout(() => {
      setAdvertPositionIndex((current) => {
        const offset =
          1 + Math.floor(Math.random() * (ADVERT_POSITIONS.length - 1));
        return (current + offset) % ADVERT_POSITIONS.length;
      });
      setAdvertImageIndex((current) => {
        const offset =
          1 + Math.floor(Math.random() * (ADVERT_IMAGES.length - 1));
        return (current + offset) % ADVERT_IMAGES.length;
      });
      setAdvertOffset({ x: 0, y: 0 });
      setAdvertVisible(true);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [advertCycle]);

  useEffect(() => {
    const delay =
      videoAdvertCycle === 0
        ? 1300 + Math.random() * 2600
        : 900 + Math.random() * 2200;
    const timer = window.setTimeout(() => {
      setVideoAdvertPositionIndex((current) => {
        const offset =
          1 + Math.floor(Math.random() * (ADVERT_POSITIONS.length - 1));
        return (current + offset) % ADVERT_POSITIONS.length;
      });
      setVideoAdvertOffset({ x: 0, y: 0 });
      setVideoAdvertVisible(true);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [videoAdvertCycle]);

  useEffect(
    () => () => {
      if (videoExcerptTimer.current) {
        window.clearTimeout(videoExcerptTimer.current);
      }
    },
    [],
  );

  const closeAdvert = () => {
    setAdvertVisible(false);
    setAdvertCycle((current) => current + 1);
  };

  const closeVideoAdvert = () => {
    if (videoExcerptTimer.current) {
      window.clearTimeout(videoExcerptTimer.current);
      videoExcerptTimer.current = null;
    }
    advertVideoRef.current?.pause();
    setVideoAdvertVisible(false);
    setVideoAdvertCycle((current) => current + 1);
  };

  const startVideoExcerpt = () => {
    const video = advertVideoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;

    const excerptLength = 15;
    const latestStart = Math.max(0, video.duration - excerptLength);
    video.currentTime = Math.random() * latestStart;
    video.muted = true;
    void video.play().catch(() => undefined);

    if (videoExcerptTimer.current) {
      window.clearTimeout(videoExcerptTimer.current);
    }
    videoExcerptTimer.current = window.setTimeout(() => {
      video.pause();
      videoExcerptTimer.current = null;
    }, excerptLength * 1000);
  };

  const startAdvertDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as Element).closest("button")) return;

    const advert = advertRef.current;
    const stage = advert?.closest<HTMLElement>(".accueil-stage");
    if (!advert || !stage) return;

    const advertBounds = advert.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    const baseLeft = advertBounds.left - advertOffset.x;
    const baseTop = advertBounds.top - advertOffset.y;

    advertDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: advertOffset.x,
      originY: advertOffset.y,
      minX: stageBounds.left - baseLeft,
      maxX: stageBounds.right - baseLeft - advertBounds.width,
      minY: stageBounds.top - baseTop,
      maxY: stageBounds.bottom - baseTop - advertBounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveAdvert = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = advertDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    setAdvertOffset({
      x: Math.max(
        drag.minX,
        Math.min(drag.maxX, drag.originX + event.clientX - drag.startX),
      ),
      y: Math.max(
        drag.minY,
        Math.min(drag.maxY, drag.originY + event.clientY - drag.startY),
      ),
    });
  };

  const stopAdvertDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (advertDrag.current?.pointerId !== event.pointerId) return;
    advertDrag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const startVideoAdvertDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as Element).closest("button")) return;

    const advert = videoAdvertRef.current;
    const stage = advert?.closest<HTMLElement>(".accueil-stage");
    if (!advert || !stage) return;

    const advertBounds = advert.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    const baseLeft = advertBounds.left - videoAdvertOffset.x;
    const baseTop = advertBounds.top - videoAdvertOffset.y;

    videoAdvertDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: videoAdvertOffset.x,
      originY: videoAdvertOffset.y,
      minX: stageBounds.left - baseLeft,
      maxX: stageBounds.right - baseLeft - advertBounds.width,
      minY: stageBounds.top - baseTop,
      maxY: stageBounds.bottom - baseTop - advertBounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveVideoAdvert = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = videoAdvertDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    setVideoAdvertOffset({
      x: Math.max(
        drag.minX,
        Math.min(drag.maxX, drag.originX + event.clientX - drag.startX),
      ),
      y: Math.max(
        drag.minY,
        Math.min(drag.maxY, drag.originY + event.clientY - drag.startY),
      ),
    });
  };

  const stopVideoAdvertDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (videoAdvertDrag.current?.pointerId !== event.pointerId) return;
    videoAdvertDrag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <section className="accueil-page" aria-label="Accueil">
      <div className="accueil-stage">
        <header className="accueil-header">
          <div className="accueil-brand">
            <button
              className="accueil-logo"
              type="button"
              onClick={onBack}
              aria-label="Retour au Tamagotchi"
            >
              WASTING SHIT
            </button>
            <button
              className="accueil-back navigation-button"
              type="button"
              onClick={onBack}
            >
              Retour
            </button>
          </div>
          <button
            className="accueil-cart"
            type="button"
            onClick={onOpenCart}
          >
            PANIER [0]
          </button>
        </header>

        <section className="shop-window" aria-label="Boutique">
          <header className="shop-titlebar">boutique//wastingshit.exe</header>
          <div className="product-grid">
            {products.map((product) => (
              <article className={`product product--${product}`} key={product}>
                <div className="product-placeholder">
                  {product === "cd" && (
                    <img style={{ "--figma-make-local-effect-type": "DROP_SHADOW", boxShadow: "rgba(0, 0, 0, 0.25) 0px 4px 4px 0px" }}
                      src={`${import.meta.env.BASE_URL}assets/product-cd.png`}
                      alt="Pochette du CD G.L.O.CC"
                    />
                  )}
                </div>
                <h2>{product}</h2>
              </article>
            ))}
          </div>
          <footer className="shop-status">
            3 dossiers · wasting shit exclusive
          </footer>
        </section>

        {isAdvertVisible && (
          <aside
            ref={advertRef}
            className="advert-window"
            aria-label="Publicité"
            aria-live="polite"
            style={
              {
                "--advert-left": `${ADVERT_POSITIONS[advertPositionIndex].left}%`,
                "--advert-top": `${ADVERT_POSITIONS[advertPositionIndex].top}%`,
                "--advert-drag-x": `${advertOffset.x}px`,
                "--advert-drag-y": `${advertOffset.y}px`,
              } as CSSProperties
            }
          >
            <header
              className="advert-titlebar"
              onPointerDown={startAdvertDrag}
              onPointerMove={moveAdvert}
              onPointerUp={stopAdvertDrag}
              onPointerCancel={stopAdvertDrag}
            >
              <span>PUBLICITÉ</span>
              <button
                className="advert-close"
                type="button"
                onClick={closeAdvert}
                aria-label="Fermer la publicité"
              >
                ×
              </button>
            </header>
            <img
              className="advert-placeholder"
              src={`${import.meta.env.BASE_URL}assets/${ADVERT_IMAGES[advertImageIndex]}`}
              alt="Portrait publicitaire"
            />
          </aside>
        )}

        {isVideoAdvertVisible && (
          <aside
            ref={videoAdvertRef}
            className="advert-window video-advert-window"
            aria-label="Publicité vidéo"
            aria-live="polite"
            style={
              {
                "--advert-left": `${ADVERT_POSITIONS[videoAdvertPositionIndex].left}%`,
                "--advert-top": `${ADVERT_POSITIONS[videoAdvertPositionIndex].top}%`,
                "--advert-drag-x": `${videoAdvertOffset.x}px`,
                "--advert-drag-y": `${videoAdvertOffset.y}px`,
              } as CSSProperties
            }
          >
            <header
              className="advert-titlebar"
              onPointerDown={startVideoAdvertDrag}
              onPointerMove={moveVideoAdvert}
              onPointerUp={stopVideoAdvertDrag}
              onPointerCancel={stopVideoAdvertDrag}
            >
              <span>VIDÉO PUBLICITAIRE</span>
              <button
                className="advert-close"
                type="button"
                onClick={closeVideoAdvert}
                aria-label="Fermer la publicité vidéo"
              >
                ×
              </button>
            </header>
            <video
              ref={advertVideoRef}
              className="advert-video"
              src={`${import.meta.env.BASE_URL}assets/advert-video.mp4`}
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={startVideoExcerpt}
            />
          </aside>
        )}

        <footer className="accueil-copyright">
          © 2026 wasting shit exclusive
        </footer>
      </div>
    </section>
  );
}

function PanierView({ onBack }: { onBack: () => void }) {
  const [quantities, setQuantities] = useState([1, 1]);
  const items = [
    { name: "CD G.L.O.CC", price: 59.99, image: "product-cd.png" },
    { name: "T-SHIRT BOBBY", price: 25.99, image: null },
  ];
  const subtotal = items.reduce(
    (sum, item, index) => sum + item.price * quantities[index],
    0,
  );
  const shipping = 4.95;
  const formatPrice = (value: number) =>
    `${value.toFixed(2).replace(".", ",")} €`;

  const updateQuantity = (index: number, amount: number) => {
    setQuantities((current) =>
      current.map((quantity, itemIndex) =>
        itemIndex === index ? Math.max(0, quantity + amount) : quantity,
      ),
    );
  };

  return (
    <section className="panier-page" aria-label="Panier">
      <div className="panier-stage">
        <header className="panier-header">
          <div className="panier-brand">
            <button
              className="panier-logo"
              type="button"
              onClick={onBack}
              aria-label="Retour à l’accueil"
            >
              WASTING SHIT
            </button>
            <button
              className="panier-back navigation-button"
              type="button"
              onClick={onBack}
            >
              Retour
            </button>
          </div>
          <div className="panier-count">PANIER [0]</div>
        </header>

        <div className="checkout-steps" aria-label="Étapes de commande">
          <div className="checkout-step checkout-step--active">
            <div className="step-icon">
              <img
                src={`${import.meta.env.BASE_URL}assets/cart-step-active.svg`}
                width="60"
                height="60"
                alt=""
              />
              <img
                className="step-check"
                src={`${import.meta.env.BASE_URL}assets/cart-step-check.svg`}
                width="30"
                height="24"
                alt=""
              />
            </div>
            <span>PANIER</span>
          </div>
          {["PAIEMENT", "CONFIRMATION"].map((step, index) => (
            <div className="checkout-step" key={step}>
              <div className="step-icon">
                <img
                  src={`${import.meta.env.BASE_URL}assets/cart-step-pending.svg`}
                  width="60"
                  height="60"
                  alt=""
                />
                <b>{index + 2}</b>
              </div>
              <span>{step}</span>
            </div>
          ))}
        </div>

        <div className="panier-layout">
          <div className="cart-items">
            {items.map((item, index) => (
              <article className="cart-item" key={item.name}>
                <div className="cart-item-image">
                  {item.image && (
                    <img
                      src={`${import.meta.env.BASE_URL}assets/${item.image}`}
                      alt={`Visuel ${item.name}`}
                    />
                  )}
                </div>
                <div className="cart-item-copy">
                  <h2>{item.name}</h2>
                  <p>{formatPrice(item.price)}</p>
                  <div className="quantity-control" aria-label="Quantité">
                    <button
                      type="button"
                      onClick={() => updateQuantity(index, -1)}
                      aria-label={`Réduire la quantité de ${item.name}`}
                    >
                      −
                    </button>
                    <output>{quantities[index]}</output>
                    <button
                      type="button"
                      onClick={() => updateQuantity(index, 1)}
                      aria-label={`Augmenter la quantité de ${item.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>
                <button
                  className="cart-remove"
                  type="button"
                  onClick={() =>
                    setQuantities((current) =>
                      current.map((quantity, itemIndex) =>
                        itemIndex === index ? 0 : quantity,
                      ),
                    )
                  }
                  aria-label={`Retirer ${item.name}`}
                >
                  ×
                </button>
              </article>
            ))}
          </div>

          <aside className="summary-window" aria-label="Récapitulatif">
            <header className="summary-titlebar">
              <span>récap.exe</span>
              <span className="window-controls" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </header>
            <div className="summary-content">
              <label htmlFor="discount-code">CODE DE RÉDUCTION</label>
              <div className="discount-row">
                <input id="discount-code" type="text" />
                <button type="button">ajouter</button>
              </div>
              <dl className="order-totals">
                <div>
                  <dt>VALEUR DE LA COMMANDE :</dt>
                  <dd>{formatPrice(subtotal)}</dd>
                </div>
                <div>
                  <dt>LIVRAISON :</dt>
                  <dd>{formatPrice(shipping)}</dd>
                </div>
                <div>
                  <dt>TOTAL :</dt>
                  <dd>{formatPrice(subtotal + shipping)}</dd>
                </div>
              </dl>
              <button className="checkout-button" type="button">
                TERMINER MA COMMANDE
              </button>
            </div>
          </aside>
        </div>

        <footer className="panier-footer">
          <strong>WASTING SHIT</strong>
          <span>Mentions légales</span>
          <span>Politique de confidentialité</span>
          <span>Cookies</span>
          <span>© 2026 wasting shit exclusive</span>
        </footer>
      </div>
    </section>
  );
}

export default function App() {
  const viewerRef = useRef<HTMLElement>(null);
  const [focused, setFocused] = useState(false);
  const [page, setPage] = useState<"viewer" | "accueil" | "panier">("viewer");

  if (page === "accueil") {
    return (
      <AccueilView
        onBack={() => setPage("viewer")}
        onOpenCart={() => setPage("panier")}
      />
    );
  }

  if (page === "panier") {
    return <PanierView onBack={() => setPage("accueil")} />;
  }

  return (
    <main
      ref={viewerRef}
      className={`viewer-shell${focused ? " viewer-shell--focused" : ""}`}
      onPointerMove={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
        const y = ((event.clientY - bounds.top) / bounds.height) * 2 - 1;

        event.currentTarget.style.setProperty("--glow-shift-x", `${x * 52}px`);
        event.currentTarget.style.setProperty("--glow-shift-y", `${y * 34}px`);
        updateVideoMotion(event.currentTarget, x, y);
        updateLogoReaction(event.currentTarget, event.clientX, event.clientY);
        updateTextReaction(event.target, event.clientX, event.clientY);
      }}
      onPointerDown={(event) => {
        const text = updateTextReaction(
          event.target,
          event.clientX,
          event.clientY,
        );
        if (text) triggerTouchTextReaction(text);

        if (
          updateLogoReaction(
            event.currentTarget,
            event.clientX,
            event.clientY,
          )
        ) {
          const viewer = event.currentTarget;
          if (logoTouchTimer) window.clearTimeout(logoTouchTimer);
          logoTouchTimer = window.setTimeout(() => {
            resetLogoReaction(viewer);
            logoTouchTimer = undefined;
          }, 700);
        }
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.setProperty("--glow-shift-x", "0px");
        event.currentTarget.style.setProperty("--glow-shift-y", "0px");
        updateVideoMotion(event.currentTarget, 0, 0);
        resetLogoReaction(event.currentTarget);
      }}
    >
      <svg
        className="text-filter-definitions"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter id="text-refraction" x="-8%" y="-18%" width="116%" height="136%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.012 0.085"
              numOctaves="2"
              seed="9"
              result="textNoise"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="textNoise"
              scale="1.8"
              xChannelSelector="R"
              yChannelSelector="B"
            />
          </filter>
        </defs>
      </svg>
      <h1
        className="viewer-title"
        data-character-logo
        aria-label="Wasting Shit"
      >
        {"WASTING SHIT".split("").map((character, index) => (
          <span
            className="logo-character"
            data-logo-character
            aria-hidden="true"
            key={`${character}-${index}`}
          >
            {character === " " ? "\u00a0" : character}
          </span>
        ))}
      </h1>
      <div className="tamagotchi-glow" aria-hidden="true" />
      <Canvas
        frameloop="always"
        camera={{ position: [0, 0.35, 5.5], fov: 36, near: 0.1, far: 100 }}
        dpr={[1, 2]}
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        }}
        shadows
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
          gl.outputColorSpace = SRGBColorSpace;
        }}
      >
        <Scene
          container={viewerRef}
          focused={focused}
          onActivate={() => setFocused((current) => !current)}
        />
      </Canvas>

      <div className="video-wall" aria-hidden={!focused}>
        {focused &&
          Array.from({ length: 5 }, (_, index) => (
            <div className="video-tile" key={index}>
              <div className="video-popup" />
            </div>
          ))}
      </div>

      <button
        className="coming-soon navigation-button reactive-text"
        data-reactive-text
        type="button"
        onClick={() => {
          setFocused(false);
          setPage("accueil");
        }}
      >
        ACCUEIL
      </button>
      <footer className="editorial-footer">
        <span className="reactive-text" data-reactive-text>
          Mentions légales
        </span>
        <span className="reactive-text" data-reactive-text>
          Politique de confidentialité
        </span>
        <span className="reactive-text" data-reactive-text>
          Cookies
        </span>
      </footer>

      {focused && (
        <button
          className="viewer-back navigation-button reactive-text"
          type="button"
          data-reactive-text
          onClick={() => setFocused(false)}
        >
          Retour
        </button>
      )}
    </main>
  );
}
