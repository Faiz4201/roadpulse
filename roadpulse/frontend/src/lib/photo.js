import {pipeline,env} from '@huggingface/transformers';
env.allowLocalModels=false;
env.backends.onnx.wasm.numThreads=1;
let model;
const labels={
  pothole:['small shallow pothole on a road','large deep pothole across a traffic lane'],
  waterlogging:['small puddle at the road edge','deep flood water covering the whole road'],
  speedbreaker:['low speed bump on a street','steep unmarked speed bump across a traffic lane'],
  blockage:['debris on a road shoulder','road completely blocked by debris or a fallen tree'],
  other:['clear undamaged road','selfie or portrait','indoor scene or household object','screenshot, text, meme or drawing','food, pet or unrelated object'],
};
export async function classify({raw_image_url,hazard_type}) {
  model ||= pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{dtype:'q8',device:'wasm'});
  const classifyImage=await model;
  const [best,second]=await classifyImage(raw_image_url,Object.values(labels).flat());
  if(best.score-second.score<0.12) return 'Uncertain match. Check the original before approval.';
  const index=labels[hazard_type].indexOf(best.label);
  if(index<0) return 'Possible mismatch. Closest description — '+best.label+'.';
  return 'Possible match — '+best.label+'. Review for '+(index?'high':'low')+' priority. A photo cannot establish depth or authenticity.';
}
