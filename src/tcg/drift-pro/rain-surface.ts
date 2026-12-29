import {
  PerspectiveCamera,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
  type Scene,
  type MeshStandardMaterial,
} from "three";

// Reflect only the architecture. Excluding road, cars, shadows and particles
// keeps the secondary pass small and avoids sampling our own render target.
export function rainSurface(pavement: MeshStandardMaterial, phone: boolean) {
  const side = phone ? 256 : 448;
  const target = new WebGLRenderTarget(side, side, { depthBuffer: true });
  const view = new PerspectiveCamera(),
    aim = new Vector3(),
    size = new Vector2();
  view.layers.set(2);
  const wet = { value: 0 };
  pavement.onBeforeCompile = (shader) => {
    shader.uniforms.wetRoad = wet;
    shader.uniforms.shopLights = { value: target.texture };
    shader.uniforms.screenSize = { value: size };
    shader.fragmentShader =
      "uniform float wetRoad; uniform sampler2D shopLights; uniform vec2 screenSize;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
     if(wetRoad>0.0){
       vec2 st=gl_FragCoord.xy/screenSize;
       st.y=1.0-st.y;
       vec2 ripple=texture2D(normalMap,vNormalMapUv*.77).rg-.5;
       st+=ripple*vec2(.032,.16);
       vec3 lightPool=texture2D(shopLights,st).rgb*.5;
       lightPool+=texture2D(shopLights,st+vec2(0.0,.012)).rgb*.25;
       lightPool+=texture2D(shopLights,st-vec2(0.0,.012)).rgb*.25;
       float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
       outgoingLight=outgoingLight*.76+lightPool*(.08+.32*grazing)*wetRoad;
     }
     #include <opaque_fragment>
   `,
      );
  };
  return {
    draw(
      renderer: WebGLRenderer,
      scene: Scene,
      camera: PerspectiveCamera,
      active: boolean,
    ) {
      wet.value = active ? 1 : 0;
      if (!active) return;
      renderer.getDrawingBufferSize(size);
      view.projectionMatrix.copy(camera.projectionMatrix);
      view.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      view.position.copy(camera.position);
      view.position.y = -0.044 - camera.position.y;
      camera.getWorldDirection(aim);
      aim.y *= -1;
      view.lookAt(aim.add(view.position));
      const previous = renderer.getRenderTarget();
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, view);
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate = shadows;
    },
    dispose() {
      target.dispose();
    },
  };
}
