"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getStoredAccessToken } from "@/components/adminApi";
import { gameLobbyRequest, type GameLobbyBanner, type GameLobbyCategory, type GameLobbyGame } from "@/lib/gameLobbyApi";
import "./page.css";

type AdminLobbyData = { categories: GameLobbyCategory[]; games: GameLobbyGame[]; banners: GameLobbyBanner[]; banner_url: string | null };
async function adminCall<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const token = getStoredAccessToken();
  if (!token) throw new Error("Administrator session required.");
  return gameLobbyRequest<T>(body, token);
}

export default function GameLobbyAdminPage() {
  const [categories,setCategories]=useState<GameLobbyCategory[]>([]);
  const [games,setGames]=useState<GameLobbyGame[]>([]);
  const [banners,setBanners]=useState<GameLobbyBanner[]>([]);
  const [bannerUrl,setBannerUrl]=useState("");
  const [bannerOrder,setBannerOrder]=useState("0");
  const [categoryName,setCategoryName]=useState("");
  const [categoryOrder,setCategoryOrder]=useState("0");
  const [categoryEditId,setCategoryEditId]=useState<string|null>(null);
  const [gameTitle,setGameTitle]=useState("");
  const [gameCategory,setGameCategory]=useState("");
  const [gameImage,setGameImage]=useState("");
  const [gameClickUrl,setGameClickUrl]=useState("");
  const [gameOrder,setGameOrder]=useState("0");
  const [gameEditId,setGameEditId]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    setLoading(true);
    try { const r=await adminCall<AdminLobbyData>({action:"admin.list"});setCategories(r.categories??[]);setGames(r.games??[]);setBanners(r.banners??[]);setError(""); }
    catch(e){setError(e instanceof Error?e.message:"Could not load Game Lobby settings.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{if(categories.length&&!gameCategory)setGameCategory(categories[0].id);},[categories,gameCategory]);

  const runAction=async(body:Record<string,unknown>,success:string)=>{
    setBusy(true);setError("");setNotice("");
    try{await adminCall(body);setNotice(success);await load();return true;}
    catch(e){setError(e instanceof Error?e.message:"Game Lobby update failed.");return false;}
    finally{setBusy(false);}
  };
  const submitBanner=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(await runAction({action:"admin.banner.create",image_url:bannerUrl,sort_order:Number(bannerOrder)},"Banner added.")){setBannerUrl("");setBannerOrder(String(banners.length+1));}
  };
  const updateBanner=(item:GameLobbyBanner,patch:Record<string,unknown>,message:string)=>void runAction({action:"admin.banner.update_item",id:item.id,...patch},message);
  const submitCategory=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();const ok=await runAction({action:categoryEditId?"admin.category.update":"admin.category.create",...(categoryEditId?{id:categoryEditId}:{}),name:categoryName,sort_order:Number(categoryOrder)},categoryEditId?"Category updated.":"Category created.");
    if(ok){setCategoryName("");setCategoryOrder("0");setCategoryEditId(null);}
  };
  const submitGame=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();const ok=await runAction({action:gameEditId?"admin.game.update":"admin.game.create",...(gameEditId?{id:gameEditId}:{}),category_id:gameCategory,admin_title:gameTitle,thumbnail_url:gameImage,click_url:gameClickUrl.trim()||null,sort_order:Number(gameOrder)},gameEditId?"Game updated.":"Game added.");
    if(ok){setGameTitle("");setGameImage("");setGameClickUrl("");setGameOrder("0");setGameEditId(null);}
  };

  return <div className="game-lobby-admin">
    <header className="game-lobby-admin-hero"><span>PLATFORM CONTENT</span><h1>Game Lobby</h1><p>Manage multiple featured banners, categories and game thumbnail cards. Existing lottery functions remain separate.</p></header>
    {error&&<p className="game-lobby-message is-error" role="alert">{error}</p>}{notice&&<p className="game-lobby-message" role="status">{notice}</p>}
    {loading?<p className="game-lobby-muted">Loading…</p>:<>
      <section className="game-lobby-admin-card">
        <h2>Add Featured Banner</h2>
        <form className="game-lobby-form" onSubmit={submitBanner}>
          <label>Banner image URL<input value={bannerUrl} onChange={e=>setBannerUrl(e.target.value)} maxLength={2048} required placeholder="https://… or /platform/images/…" /></label>
          <label>Display order<input type="number" value={bannerOrder} onChange={e=>setBannerOrder(e.target.value)} min={-100000} max={100000} step={1} required /></label>
          {bannerUrl&&<div className="game-lobby-banner-preview"><img src={bannerUrl} alt="Banner preview" /></div>}
          <button type="submit" disabled={busy}>Add Banner</button>
        </form>
        <div className="game-lobby-admin-list">
          {banners.length===0?<p className="game-lobby-muted">No banners added.</p>:banners.map(item=><article key={item.id} className="game-lobby-admin-row game-row">
            <img src={item.image_url} alt="" /><div className="game-lobby-row-copy"><strong>Banner · Order {item.sort_order}</strong><small>{item.is_active?"Active":"Hidden"} · {item.image_url}</small></div>
            <div className="game-lobby-row-actions">
              <button type="button" disabled={busy} onClick={()=>{const v=window.prompt("New display order",String(item.sort_order));if(v!==null&&v.trim()!=="")updateBanner(item,{sort_order:Number(v)},"Banner order updated.");}}>Order</button>
              <button type="button" disabled={busy} onClick={()=>updateBanner(item,{is_active:!item.is_active},"Banner status updated.")}>{item.is_active?"Hide":"Show"}</button>
              <button type="button" className="is-danger" disabled={busy} onClick={()=>{if(window.confirm("Permanently delete this banner?"))void runAction({action:"admin.banner.delete",id:item.id},"Banner deleted.");}}>Delete</button>
            </div>
          </article>)}
        </div>
      </section>

      <section className="game-lobby-admin-card"><h2>{categoryEditId?"Edit Category":"Add Category"}</h2>
        <form onSubmit={submitCategory} className="game-lobby-form">
          <label>Category name<input value={categoryName} onChange={e=>setCategoryName(e.target.value)} maxLength={60} required /></label>
          <label>Display order<input type="number" value={categoryOrder} onChange={e=>setCategoryOrder(e.target.value)} min={-100000} max={100000} step={1} required /></label>
          <div className="game-lobby-form-actions"><button disabled={busy}>{categoryEditId?"Save Category":"Add Category"}</button>{categoryEditId&&<button type="button" className="is-secondary" onClick={()=>{setCategoryEditId(null);setCategoryName("");}}>Cancel</button>}</div>
        </form>
        <div className="game-lobby-admin-list">{categories.map(item=><article key={item.id} className="game-lobby-admin-row"><div><strong>{item.name}</strong><small>Order {item.sort_order} · {item.is_active?"Active":"Hidden"}</small></div><div className="game-lobby-row-actions">
          <button type="button" disabled={busy} onClick={()=>{setCategoryEditId(item.id);setCategoryName(item.name);setCategoryOrder(String(item.sort_order));}}>Edit</button>
          <button type="button" disabled={busy} onClick={()=>void runAction({action:"admin.category.update",id:item.id,is_active:!item.is_active},"Category status updated.")}>{item.is_active?"Hide":"Show"}</button>
          <button type="button" className="is-danger" disabled={busy} onClick={()=>{if(window.confirm("Delete this category?"))void runAction({action:"admin.category.delete",id:item.id},"Category deleted.");}}>Delete</button>
        </div></article>)}</div>
      </section>

      <section className="game-lobby-admin-card"><h2>{gameEditId?"Edit Game Thumbnail":"Add Game Thumbnail"}</h2>
        {categories.length===0?<p className="game-lobby-muted">Add a category first.</p>:<form onSubmit={submitGame} className="game-lobby-form">
          <label>Admin-only game name<input value={gameTitle} onChange={e=>setGameTitle(e.target.value)} maxLength={80} required /></label>
          <label>Category<select value={gameCategory} onChange={e=>setGameCategory(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Thumbnail Image URL<input value={gameImage} onChange={e=>setGameImage(e.target.value)} maxLength={2048} required placeholder="https://… or /platform/images/…" /></label>
          <label>Click / Game URL <span className="game-lobby-field-help">Optional. Enter an internal path such as /platform/Ticket/Chart or an https:// URL.</span><input type="text" value={gameClickUrl} onChange={e=>setGameClickUrl(e.target.value)} maxLength={2048} placeholder="/platform/Ticket/Chart or https://example.com/game" /></label>
          <label>Display order<input type="number" value={gameOrder} onChange={e=>setGameOrder(e.target.value)} min={-100000} max={100000} step={1} required /></label>
          {gameImage&&<div className="game-lobby-thumbnail-preview"><img src={gameImage} alt="Thumbnail preview" /></div>}
          <div className="game-lobby-form-actions"><button disabled={busy}>{gameEditId?"Save Game":"Add Game"}</button>{gameEditId&&<button type="button" className="is-secondary" onClick={()=>{setGameEditId(null);setGameTitle("");setGameImage("");setGameClickUrl("");}}>Cancel</button>}</div>
        </form>}
        <div className="game-lobby-admin-list">{games.map(item=><article key={item.id} className="game-lobby-admin-row game-row"><img src={item.thumbnail_url} alt="" /><div className="game-lobby-row-copy"><strong>{item.admin_title}</strong><small>{categories.find(c=>c.id===item.category_id)?.name??"Unknown"} · Order {item.sort_order} · {item.is_active?"Active":"Hidden"} · {item.click_url?"Link set":"No link"}</small></div><div className="game-lobby-row-actions">
          <button type="button" disabled={busy} onClick={()=>{setGameEditId(item.id);setGameTitle(item.admin_title);setGameCategory(item.category_id);setGameImage(item.thumbnail_url);setGameClickUrl(item.click_url??"");setGameOrder(String(item.sort_order));}}>Edit</button>
          <button type="button" disabled={busy} onClick={()=>void runAction({action:"admin.game.status",id:item.id,is_active:!item.is_active},"Game status updated.")}>{item.is_active?"Hide":"Show"}</button>
          <button type="button" className="is-danger" disabled={busy} onClick={()=>{if(window.confirm("Delete this game card?"))void runAction({action:"admin.game.delete",id:item.id},"Game deleted.");}}>Delete</button>
        </div></article>)}</div>
      </section>
      <button className="game-lobby-refresh" type="button" disabled={busy} onClick={()=>void load()}>Refresh settings</button>
    </>}
  </div>;
}
