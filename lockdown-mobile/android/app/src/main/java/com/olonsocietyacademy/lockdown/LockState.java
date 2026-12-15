package com.olonsocietyacademy.lockdown;
import android.content.Context;
import android.content.SharedPreferences;
public final class LockState {
 private static SharedPreferences prefs(Context c){return c.getSharedPreferences("lockdown",Context.MODE_PRIVATE);}
 public static long remaining(Context c){return Math.max(0,prefs(c).getLong("until",0)-System.currentTimeMillis());}
 public static boolean start(Context c,int minutes){
  if(remaining(c)>0 || !(minutes==15||minutes==30||minutes==60||minutes==120||minutes==480))return false;
  return prefs(c).edit().putLong("until",System.currentTimeMillis()+minutes*60000L).commit();
 }
 public static boolean target(CharSequence p){return p!=null&&("net.metaquotes.metatrader4".contentEquals(p)||"net.metaquotes.metatrader5".contentEquals(p));}
}