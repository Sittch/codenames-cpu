// text vectors -> unit int8 rows (x*400) + word list. argv: dims out multi(0/1)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
int main(int c,char**v){int D=atoi(v[1]);char f[300];snprintf(f,300,"%s.vec",v[2]);FILE*o=fopen(f,"wb");snprintf(f,300,"%s.words",v[2]);FILE*w=fopen(f,"wb");
int multi=atoi(v[3]);static char *l=0;size_t cap=0;ssize_t n;float x[400];signed char q[400];n=getline(&l,&cap,stdin);long k=0;
while((n=getline(&l,&cap,stdin))>0){char*p=strchr(l,' ');if(!p)continue;*p++=0;
 if(strlen(l)>80)continue; if(multi){char*t=strchr(l+3,'/');if(!t||!strncmp(l,"/c/mul",6)||!strncmp(l,"/c/en/",6))continue;int us=0,dg=0;for(char*r=t+1;*r;r++){us+=*r=='_';dg+=(*r>='0'&&*r<='9')||*r=='#';}if(us>(strncmp(l,"/c/vi",5)?0:1)||dg)continue;}
 double s=0;int i;for(i=0;i<D;i++){while(*p==' ')p++;int g=1;if(*p=='-'){g=-1;p++;}double a=0;while(*p>='0'&&*p<='9')a=a*10+*p++-'0';if(*p=='.'){p++;double m=.1;while(*p>='0'&&*p<='9'){a+=m*(*p++-'0');m/=10;}}if(*p=='e'){p++;int e=strtol(p,&p,10);a*=pow(10,e);}x[i]=g*a;s+=a*a;}
 s=400/sqrt(s+1e-12);for(i=0;i<D;i++){float y=roundf(x[i]*s);q[i]=y>127?127:y<-127?-127:y;}
 fwrite(q,1,D,o);fputs(l,w);fputc('\n',w);k++;}
printf("%s %ld\n",v[2],k);}
