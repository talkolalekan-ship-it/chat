import test from "node:test";
import assert from "node:assert/strict";
import {statusPreviewUrl,statusVisualKind,statusPlaybackPercent} from "../lib/status-preview.ts";
test("canonical image and video get a compact actual preview",()=>{
 assert.equal(statusPreviewUrl("https://res.cloudinary.com/example/image/upload/v123/folder/photo.heic","image"),"https://res.cloudinary.com/example/image/upload/c_fill,w_160,h_160,g_center,f_jpg,q_auto/v123/folder/photo.jpg");
 assert.equal(statusPreviewUrl("https://res.cloudinary.com/example/video/upload/v123/my-video.mp4","video"),"https://res.cloudinary.com/example/video/upload/so_0,c_fill,w_160,h_160,g_center,f_jpg,q_auto/v123/my-video.jpg");
});
test("avoid arbitrary or private/signed transformation routes",()=>{
 for(const u of ["https://example.invalid/video/upload/v123/a.mp4","https://res.cloudinary.com/example/video/authenticated/v123/a.mp4","https://res.cloudinary.com/example/video/upload/a.mp4","https://res.cloudinary.com/example/video/upload/w_100/v123/a.mp4","https://res.cloudinary.com/example/video/upload/v123/a.mp4?sig=x","http://res.cloudinary.com/example/video/upload/v123/a.mp4","https://res.cloudinary.com/example/video/upload/v123/%2e%2e/a.mp4"])assert.equal(statusPreviewUrl(u,"video"),null);
 assert.equal(statusPreviewUrl("https://res.cloudinary.com/example/image/upload/v123/a.webp","video"),null);
});
test("detect old and current status media formats",()=>{assert.equal(statusVisualKind("image","url"),"image");assert.equal(statusVisualKind("video/mp4","url"),"video");assert.equal(statusVisualKind("video",null),"text");assert.equal(statusVisualKind("text","url"),"text")});
test("video progress remains bounded and finite",()=>{assert.equal(statusPlaybackPercent(10,20),50);assert.equal(statusPlaybackPercent(30,20),100);assert.equal(statusPlaybackPercent(-1,20),0);assert.equal(statusPlaybackPercent(1,Infinity),0)});
