package com.olonsocietyacademy.lockdown;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.provider.Settings;
public final class LockState {
 private static SharedPreferences prefs(Context c){return c.getSharedPreferences("lockdown",Context.MODE_PRIVATE);}
 private static int boot(Context c){try{return Settings.Global.getInt(c.getContentResolver(),Settings.Global.BOOT_COUNT);}catch(Exception e){return -1;}}
 public static long remaining(Context c){
  SharedPreferences p=prefs(c);
  long wall=p.getLong("until",0), mono=p.getLong("elapsed_until",0);
  int recorded=p.getInt("boot",-1), current=boot(c);
  if(current>=0 && recorded==current && mono>0)return Math.max(0,mono-SystemClock.elapsedRealtime());
  return Math.max(0,wall-System.currentTimeMillis());
 }
 public static synchronized boolean start(Context c,int minutes){
  if(remaining(c)>0 || !(minutes==15||minutes==30||minutes==60||minutes==120||minutes==480))return false;
  long duration=minutes*60000L;
  return prefs(c).edit().putLong("until",System.currentTimeMillis()+duration).putLong("elapsed_until",SystemClock.elapsedRealtime()+duration).putInt("boot",boot(c)).commit();
 }
 public static boolean target(CharSequence p){return p!=null&&("net.metaquotes.metatrader4".contentEquals(p)||"net.metaquotes.metatrader5".contentEquals(p));}
}